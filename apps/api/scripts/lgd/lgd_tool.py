"""
LGD (Local Government Directory) fetch tool for NLAMS.

Source: the public-domain daily mirror of lgdirectory.gov.in published by the
ramSeraph/opendata project (GitHub release "lgd-parquet-latest"). Every file is
checked against the SHA-256 listed in the mirror's metadata.json before use.

This tool only moves data: it downloads, verifies and converts each dataset to
gzip NDJSON with the columns exactly as published. Validation, de-duplication,
upserts and sync records are done by the API loader (npm run lgd:load).

Usage (needs Python 3.10+ with pandas and pyarrow):
  python lgd_tool.py fetch  --out <dir>            download + verify + convert
  python lgd_tool.py static --src <dir> --repo <repo-root>
                                                    regenerate the state/district
                                                    lists used by the web app and API
"""
import argparse
import datetime as dt
import gzip
import hashlib
import json
import os
import sys
import urllib.request

METADATA_URL = "https://github.com/ramSeraph/opendata/releases/download/lgd-parquet-latest/metadata.json"
SOURCE = {
    "id": "lgd-opendata-mirror",
    "name": "Local Government Directory (LGD), Ministry of Panchayati Raj",
    "publisher": "Ministry of Panchayati Raj, Government of India (via the ramSeraph/opendata public mirror)",
    "url": "https://github.com/ramSeraph/opendata/releases/tag/lgd-parquet-latest",
    "upstream_url": "https://lgdirectory.gov.in/",
    "licence": "Public government data; mirror published under the Unlicense (public domain)",
}
DATASETS = [
    "states",
    "districts",
    "subdistricts",
    "blocks",
    "villages",
    "villages_by_blocks",
    "gp_mapping",
    "pri_local_bodies",
    "urban_local_bodies",
    "urban_local_body_wards",
]


def _get(url: str, dest: str, retries: int = 5) -> None:
    last = None
    for _ in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "nlams-lgd-sync"})
            with urllib.request.urlopen(req, timeout=120) as r, open(dest + ".part", "wb") as f:
                while True:
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
            os.replace(dest + ".part", dest)
            return
        except Exception as e:  # network resets happen on large files
            last = e
    raise RuntimeError(f"download failed: {url}: {last}")


def _sha256(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch(out: str) -> None:
    import pandas as pd

    os.makedirs(out, exist_ok=True)
    meta_path = os.path.join(out, "metadata.json")
    _get(METADATA_URL, meta_path)
    meta = json.load(open(meta_path, encoding="utf-8"))
    manifest = {
        "source": SOURCE,
        "metadata_published_at": meta.get("published_at"),
        "fetched_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "datasets": {},
    }
    for name in DATASETS:
        entry = meta["datasets"][name]
        f = entry["daily"]["file"]
        parquet = os.path.join(out, f"{name}.parquet")
        if not (os.path.exists(parquet) and _sha256(parquet) == f["sha256"]):
            _get(f["url"], parquet)
        got = _sha256(parquet)
        if got != f["sha256"]:
            raise RuntimeError(f"{name}: SHA-256 mismatch (expected {f['sha256']}, got {got})")
        df = pd.read_parquet(parquet)
        ndjson = os.path.join(out, f"{name}.ndjson.gz")
        with gzip.open(ndjson, "wt", encoding="utf-8") as g:
            for rec in df.to_dict(orient="records"):
                g.write(json.dumps({k: (None if v is None else str(v)) for k, v in rec.items()}, ensure_ascii=False))
                g.write("\n")
        manifest["datasets"][name] = {
            "observed_on": entry["daily"].get("observed_on"),
            "identity": entry.get("identity"),
            "sha256": f["sha256"],
            "source_url": f["url"],
            "rows": int(len(df)),
            "columns": list(df.columns),
            "file": f"{name}.ndjson.gz",
        }
        print(f"{name}: {len(df)} rows, sha256 verified", flush=True)
    with open(os.path.join(out, "manifest.json"), "w", encoding="utf-8") as m:
        json.dump(manifest, m, indent=2)
    print("manifest written", flush=True)


# ---------------------------------------------------------------- static lists

ISO = {  # ISO 3166-2:IN codes, used by the landing-page map
    "35": "IN-AN", "28": "IN-AP", "12": "IN-AR", "18": "IN-AS", "10": "IN-BR", "4": "IN-CH", "22": "IN-CT",
    "7": "IN-DL", "30": "IN-GA", "24": "IN-GJ", "6": "IN-HR", "2": "IN-HP", "1": "IN-JK", "20": "IN-JH",
    "29": "IN-KA", "32": "IN-KL", "37": "IN-LA", "31": "IN-LD", "23": "IN-MP", "27": "IN-MH", "14": "IN-MN",
    "17": "IN-ML", "15": "IN-MZ", "13": "IN-NL", "21": "IN-OR", "34": "IN-PY", "3": "IN-PB", "8": "IN-RJ",
    "11": "IN-SK", "33": "IN-TN", "36": "IN-TG", "38": "IN-DH", "16": "IN-TR", "9": "IN-UP", "5": "IN-UK",
    "19": "IN-WB",
}


def display_state_name(lgd_name: str) -> str:
    """LGD capitalises conjunctions ("Jammu And Kashmir"); show them in lower case, drop a leading "The"."""
    name = lgd_name.strip()
    if name.lower().startswith("the "):
        name = name[4:]
    return " ".join(w if w.lower() != "and" else "and" for w in name.split())


def _rows(src: str, name: str):
    with gzip.open(os.path.join(src, f"{name}.ndjson.gz"), "rt", encoding="utf-8") as g:
        for line in g:
            yield json.loads(line)


def _q(s: str) -> str:
    return "'" + s.replace("\\", "\\\\").replace("'", "\\'") + "'"


def static(src: str, repo: str) -> None:
    manifest = json.load(open(os.path.join(src, "manifest.json"), encoding="utf-8"))
    observed = manifest["datasets"]["districts"]["observed_on"]
    states = sorted(_rows(src, "states"), key=lambda r: (r["state_or_ut"] != "S", display_state_name(r["state_name"])))
    districts = {}
    for d in _rows(src, "districts"):
        districts.setdefault(d["state_code"], []).append(d)
    for k in districts:
        districts[k].sort(key=lambda d: d["district_name"].lower())
    if len(states) != 36 or sum(len(v) for v in districts.values()) < 700:
        sys.exit("refusing: unexpected LGD state/district counts")
    for s in states:
        if s["state_code"] not in ISO:
            sys.exit(f"no ISO code for LGD state {s['state_code']} {s['state_name']}")

    header = (
        f"// GENERATED from the Local Government Directory (LGD) snapshot of {observed}\n"
        f"// by apps/api/scripts/lgd/lgd_tool.py static. Do not edit by hand.\n"
        f"// Source: {SOURCE['upstream_url']} (mirror: {SOURCE['url']}).\n"
    )

    # Web list
    web = [header, "\nexport interface DistrictItem {\n  /** LGD district code, prefixed: 'LGD-<code>'. */\n  code: string;\n  lgdCode: number;\n  name: string;\n}\n",
           "\nexport interface StateOrUtItem {\n  /** ISO 3166-2:IN code. */\n  code: string;\n  lgdCode: number;\n  name: string;\n  type: 'STATE' | 'UNION_TERRITORY';\n  districts: DistrictItem[];\n}\n",
           f"\nexport const LGD_SNAPSHOT_DATE = '{observed}';\n",
           "\nexport const INDIA_ADMINISTRATIVE_DATA: StateOrUtItem[] = [\n"]
    for s in states:
        web.append("  {\n")
        web.append(f"    code: '{ISO[s['state_code']]}',\n    lgdCode: {int(s['state_code'])},\n    name: {_q(display_state_name(s['state_name']))},\n")
        web.append(f"    type: '{'STATE' if s['state_or_ut'] == 'S' else 'UNION_TERRITORY'}',\n    districts: [\n")
        for d in districts.get(s["state_code"], []):
            web.append(f"      {{ code: 'LGD-{int(d['district_code'])}', lgdCode: {int(d['district_code'])}, name: {_q(d['district_name'])} }},\n")
        web.append("    ],\n  },\n")
    web.append("];\n")
    web.append(
        """
const norm = (v: string) => v.trim().toLowerCase().replace(/\\s*&\\s*/g, ' and ').replace(/^the\\s+/, '').replace(/\\s+/g, ' ');

export function getAllStatesAndUTs(): StateOrUtItem[] {
  return INDIA_ADMINISTRATIVE_DATA;
}

export function getStateOrUTByName(name: string): StateOrUtItem | undefined {
  if (!name) return undefined;
  const n = norm(name);
  return INDIA_ADMINISTRATIVE_DATA.find((item) => norm(item.name) === n || item.code.toLowerCase() === n);
}

export function getDistrictsByStateName(stateName: string): DistrictItem[] {
  return getStateOrUTByName(stateName)?.districts ?? [];
}

export function isValidDistrictForState(stateName: string, districtName: string): boolean {
  if (!districtName) return false;
  const n = norm(districtName);
  return getDistrictsByStateName(stateName).some((d) => norm(d.name) === n || d.code.toLowerCase() === n);
}
"""
    )
    web_path = os.path.join(repo, "apps", "web", "src", "data", "indiaAdministrativeData.ts")
    with open(web_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("".join(web))

    # API list
    api = [header, "\nexport interface IndiaAdminArea {\n  code: string;\n  lgdCode: number;\n  name: string;\n  type: 'STATE' | 'UNION_TERRITORY';\n  districts: { lgdCode: number; name: string }[];\n}\n",
           f"\nexport const LGD_SNAPSHOT_DATE = '{observed}';\n",
           "\nexport const INDIA_ADMIN_AREAS: IndiaAdminArea[] = [\n"]
    for s in states:
        api.append(f"  {{\n    code: '{ISO[s['state_code']]}',\n    lgdCode: {int(s['state_code'])},\n    name: {_q(display_state_name(s['state_name']))},\n")
        api.append(f"    type: '{'STATE' if s['state_or_ut'] == 'S' else 'UNION_TERRITORY'}',\n    districts: [\n")
        for d in districts.get(s["state_code"], []):
            api.append(f"      {{ lgdCode: {int(d['district_code'])}, name: {_q(d['district_name'])} }},\n")
        api.append("    ],\n  },\n")
    api.append("];\n")
    api_path = os.path.join(repo, "apps", "api", "src", "common", "india", "india-admin-areas.data.ts")
    with open(api_path, "w", encoding="utf-8", newline="\n") as f:
        f.write("".join(api))
    print(f"wrote {web_path}\nwrote {api_path}\n{len(states)} states/UTs, {sum(len(v) for v in districts.values())} districts (LGD {observed})")


def main() -> None:
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--out", required=True)
    s = sub.add_parser("static")
    s.add_argument("--src", required=True)
    s.add_argument("--repo", required=True)
    a = p.parse_args()
    if a.cmd == "fetch":
        fetch(os.path.abspath(a.out))
    else:
        static(os.path.abspath(a.src), os.path.abspath(a.repo))


if __name__ == "__main__":
    main()
