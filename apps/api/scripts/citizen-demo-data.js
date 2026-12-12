#!/usr/bin/env node
/**
 * HYPOTHETICAL citizen / landowner demo data, created through the NLAMS API exactly as real users
 * would: citizens register, the Super Admin routes and the Revenue Officer verifies them, the
 * Revenue Officer records parcels in the land register, citizens claim their land and the officer
 * decides. So every invariant (permissions, audit trail, tamper-evident ownership ledger) holds.
 *
 *   node scripts/citizen-demo-data.js --api http://localhost:3001/api/v1 [--default-passwords]
 *
 * Everything is fictitious and marked as demo: e-mails end in @example.in, ID numbers start with
 * DEMO, record references start with DEMO-, and remarks say "DEMO". People are invented; villages
 * are real LGD villages; parcel boundaries are approximate demo plots near the taluk town.
 * Safe to re-run: existing citizens, parcels and decided claims are left as they are.
 *
 * Officer passwords: the SEED_* values in apps/api/.env (never printed), or the seed defaults with
 * --default-passwords (the integration-test database).
 */
const fs = require('fs');
const path = require('path');

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const API = arg('api', 'http://localhost:3001/api/v1').replace(/\/$/, '');
const ENV = Object.fromEntries(
  (fs.existsSync(path.join(__dirname, '..', '.env')) ? fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8') : '')
    .split(/\r?\n/).filter((l) => /^SEED_/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }),
);
const OFFICER_PASSWORD = process.argv.includes('--default-passwords') ? 'DevAdmin@NLAMS2026!' : ENV.SEED_DEFAULT_PASSWORD || 'DevAdmin@NLAMS2026!';
const CITIZEN_PASSWORD = 'Demo#Citizen2026';

const PDF = (title) => new Blob([Buffer.concat([Buffer.from(`%PDF-1.4\n% DEMO document: ${title}. Hypothetical data, not a real record.\n`), Buffer.alloc(512, 0x20)])], { type: 'application/pdf' });

// ---------------------------------------------------------------- the hypothetical people and land
const KA = { state: 'Karnataka', district: 'Bengaluru Urban', tehsil: 'Anekal', officer: 'ka.revenue.officer@nlams.gov.in', source: 'RTC_PAHANI', pincode: '562106', base: [77.6953, 12.7105] };
const MH_BHI = { state: 'Maharashtra', district: 'Thane', tehsil: 'Bhiwandi', officer: 'revenue.officer@nlams.gov.in', source: 'SATBARA_7_12', pincode: '421302', base: [73.0631, 19.2967] };
const MH_SHA = { state: 'Maharashtra', district: 'Thane', tehsil: 'Shahapur', officer: 'revenue.officer@nlams.gov.in', source: 'SATBARA_7_12', pincode: '421601', base: [73.327, 19.451] };

const CITIZENS = [
  { key: 'lakshmamma', id: 1, name: 'Lakshmamma Gowda', at: KA, village: 'Adur', phone: '9845012301', outcome: 'VERIFY' },
  { key: 'ravi', id: 2, name: 'Ravi Kumar Reddy', at: KA, village: 'Chokkasandra', phone: '9845012302', outcome: 'VERIFY' },
  { key: 'shobha', id: 3, name: 'Shobha Hegde', at: KA, village: 'Neriga', phone: '9845012303', outcome: 'VERIFY' },
  { key: 'irfan', id: 4, name: 'Mohammed Irfan Pasha', at: KA, village: 'Buragunte', phone: '9845012304', outcome: 'VERIFY' },
  { key: 'kavya', id: 5, name: 'Kavya Shetty', at: KA, village: 'Honnakalasapura', phone: '9845012305', outcome: 'PENDING' },
  { key: 'venkatesh', id: 6, name: 'Venkatesh Murthy', at: KA, village: 'Gudighattanahalli', phone: '9845012306', outcome: 'REJECT' },
  { key: 'sunita', id: 7, name: 'Sunita Prakash Patil', at: MH_BHI, village: 'Kalwar', phone: '9822012307', outcome: 'VERIFY' },
  { key: 'ganesh', id: 8, name: 'Ganesh Jadhav', at: MH_BHI, village: 'Dapode', phone: '9822012308', outcome: 'VERIFY' },
  { key: 'ayesha', id: 9, name: 'Ayesha Shaikh', at: MH_SHA, village: 'Madh', phone: '9822012309', outcome: 'VERIFY' },
  { key: 'rahul', id: 10, name: 'Rahul Deshmukh', at: MH_SHA, village: 'Ajnup', phone: '9822012310', outcome: 'PENDING' },
];

/** Parcels recorded in the land register; `claim` says which citizen claims a share and what the officer decides. */
const PARCELS = [
  { ref: 'DEMO-KA-RTC-0001', at: KA, village: 'Adur', survey: '23/1', area: 1.62, type: 'AGRICULTURAL', d: [0.01, 0.006],
    owners: [{ fullName: 'Lakshmamma Gowda', fatherOrSpouseName: 'Nanjegowda', aadhaarLast4: '4102', sharePercent: 60 }, { fullName: 'Nagaraju Gowda', fatherOrSpouseName: 'Nanjegowda', sharePercent: 40 }],
    claim: { by: 'lakshmamma', decide: 'VERIFY', note: 'Inherited from my father-in-law; mutation done in 2019.' } },
  { ref: 'DEMO-KA-RTC-0002', at: KA, village: 'Chokkasandra', survey: '78/2', area: 2.05, type: 'AGRICULTURAL', d: [-0.012, 0.014],
    owners: [{ fullName: 'Ravi Kumar Reddy', fatherOrSpouseName: 'Narayana Reddy', aadhaarLast4: '7731', sharePercent: 100 }],
    claim: { by: 'ravi', decide: 'VERIFY', note: 'Purchased by registered sale deed in 2016.' },
    encumbrance: { type: 'MORTGAGE', holder: 'Demo Gramin Bank, Anekal branch', referenceNumber: 'DEMO-LN-2023-0457', description: 'DEMO crop loan secured on the land.' } },
  { ref: 'DEMO-KA-RTC-0003', at: KA, village: 'Neriga', survey: '112/3', area: 0.81, type: 'AGRICULTURAL', d: [0.018, -0.009],
    owners: [{ fullName: 'Shobha Hegde', fatherOrSpouseName: 'Ramachandra Hegde', sharePercent: 50 }, { fullName: 'Suresh Hegde', fatherOrSpouseName: 'Ramachandra Hegde', sharePercent: 50 }],
    claim: { by: 'shobha', decide: null, note: 'Joint holding with my brother after partition.' } },
  { ref: 'DEMO-KA-RTC-0004', at: KA, village: 'Buragunte', survey: '9', area: 1.2, type: 'HOMESTEAD', d: [-0.02, -0.012],
    owners: [{ fullName: 'Abdul Rasheed', fatherOrSpouseName: 'Abdul Kareem', sharePercent: 100 }],
    claim: { by: 'irfan', decide: 'REJECT', note: 'My grandfather owned this land.' } },
  { ref: 'DEMO-KA-RTC-0005', at: KA, village: 'Honnakalasapura', survey: '45/1A', area: 3.4, type: 'AGRICULTURAL', d: [0.026, 0.02],
    owners: [{ fullName: 'Kavya Shetty', fatherOrSpouseName: 'Prabhakar Shetty', sharePercent: 100 }] },
  { ref: 'DEMO-MH-712-0001', at: MH_BHI, village: 'Kalwar', survey: '56/2', area: 0.95, type: 'AGRICULTURAL', d: [0.012, 0.008],
    owners: [{ fullName: 'Sunita Prakash Patil', fatherOrSpouseName: 'Prakash Patil', aadhaarLast4: '2290', sharePercent: 50 }, { fullName: 'Prakash Dattatray Patil', fatherOrSpouseName: 'Dattatray Patil', sharePercent: 50 }],
    claim: { by: 'sunita', decide: 'VERIFY', note: 'Joint holding with my husband as per 7/12 extract.' } },
  { ref: 'DEMO-MH-712-0002', at: MH_BHI, village: 'Dapode', survey: '14/1', area: 1.35, type: 'AGRICULTURAL', d: [-0.015, 0.011],
    owners: [{ fullName: 'Ganesh Jadhav', fatherOrSpouseName: 'Shankar Jadhav', sharePercent: 100 }],
    claim: { by: 'ganesh', decide: null, note: 'Ancestral land, recorded in my name since 2012.' } },
  { ref: 'DEMO-MH-712-0003', at: MH_SHA, village: 'Madh', survey: '203', area: 2.6, type: 'AGRICULTURAL', d: [0.014, -0.01],
    owners: [{ fullName: 'Yusuf Shaikh', fatherOrSpouseName: 'Ibrahim Shaikh', sharePercent: 70 }, { fullName: 'Ayesha Shaikh', fatherOrSpouseName: 'Yusuf Shaikh', sharePercent: 30 }] },
  { ref: 'DEMO-MH-712-0004', at: MH_SHA, village: 'Ajnup', survey: '88/4', area: 0.6, type: 'GOVERNMENT_WASTE', d: [-0.018, -0.014],
    owners: [{ fullName: 'Gram Panchayat Ajnup', sharePercent: 100 }] },
];

// ---------------------------------------------------------------- HTTP helpers
async function call(method, url, { token, body, form } = {}) {
  const res = await fetch(API + url, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: form ?? (body ? JSON.stringify(body) : undefined),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json };
}
async function must(method, url, opts) {
  const r = await call(method, url, opts);
  if (r.status >= 400) throw new Error(`${method} ${url} → ${r.status} ${JSON.stringify(r.body?.message ?? r.body)}`);
  return r.body;
}
async function login(email, loginType, password) {
  const r = await call('POST', '/auth/login', { body: { email, password, loginType } });
  if (r.status !== 200) throw new Error(`Sign-in failed for ${email} (${r.status})`);
  return r.body.accessToken;
}
const emailOf = (c) => `demo.${c.key}@example.in`;
const idOf = (c) => `DEMOP${String(c.id).padStart(4, '0')}A`;

function plot([lon, lat], [dx, dy], areaHa) {
  const side = Math.sqrt(areaHa * 10000); // metres
  const dLat = side / 111320 / 2;
  const dLon = side / (111320 * Math.cos((lat * Math.PI) / 180)) / 2;
  const cx = lon + dx, cy = lat + dy;
  const r = (v) => Math.round(v * 1e6) / 1e6;
  return { type: 'Polygon', coordinates: [[[r(cx - dLon), r(cy - dLat)], [r(cx + dLon), r(cy - dLat)], [r(cx + dLon), r(cy + dLat)], [r(cx - dLon), r(cy + dLat)], [r(cx - dLon), r(cy - dLat)]]] };
}

// ---------------------------------------------------------------- run
(async () => {
  console.log(`NLAMS demo citizens → ${API}`);
  const admin = await login('superadmin@nlams.gov.in', 'ADMIN', OFFICER_PASSWORD);
  const officers = {};
  for (const e of new Set(CITIZENS.map((c) => c.at.officer))) officers[e] = await login(e, 'OFFICER', OFFICER_PASSWORD);

  // 1. Registrations
  for (const c of CITIZENS) {
    const fd = new FormData();
    const fields = { fullName: c.name, email: emailOf(c), phone: c.phone, password: CITIZEN_PASSWORD, idProofType: 'PAN', idProofNumber: idOf(c), state: c.at.state, district: c.at.district, tehsil: c.at.tehsil, village: c.village, addressLine: `DEMO address, near Panchayat office, ${c.village}`, pincode: c.at.pincode, declaration: 'true' };
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    fd.set('idProof', PDF(`identity proof of ${c.name}`), 'demo-id.pdf');
    const r = await call('POST', '/citizen/register', { form: fd });
    console.log(`register ${c.name}: ${r.status === 201 ? 'registered' : r.status === 409 ? 'already registered' : `ERROR ${r.status} ${JSON.stringify(r.body?.message)}`}`);
  }

  // 2. Routing + identity decisions
  const regs = [];
  for (const status of ['PENDING', 'VERIFIED', 'REJECTED']) regs.push(...(await must('GET', `/citizen-services/registrations?status=${status}&assigned=all&limit=100`, { token: admin })).items);
  for (const c of CITIZENS) {
    const reg = regs.find((r) => r.fullName === c.name && r.village === c.village && r.district === c.at.district);
    if (!reg) { console.log(`  ! no registration found for ${c.name}`); continue; }
    if (reg.status !== 'PENDING' || c.outcome === 'PENDING') { console.log(`identity ${c.name}: ${reg.status}`); continue; }
    if (!reg.assignedOfficer) {
      const eligible = await must('GET', `/citizen-services/registrations/${reg.id}/eligible-officers`, { token: admin });
      const me = await must('GET', '/auth/me', { token: officers[c.at.officer] }).catch(() => null);
      const target = eligible.find((o) => me && o.id === (me.id ?? me.user?.id)) ?? eligible[0];
      if (!target) { console.log(`  ! no eligible Revenue Officer for ${c.name}`); continue; }
      await must('POST', `/citizen-services/registrations/${reg.id}/assign`, { token: admin, body: { officerId: target.id } });
    }
    const remarks = c.outcome === 'VERIFY' ? 'DEMO: identity document checked against the original at the taluk office.' : 'DEMO: identity document image is unreadable; please register again with a clear copy.';
    await must('POST', `/citizen-services/registrations/${reg.id}/decision`, { token: officers[c.at.officer], body: { decision: c.outcome, remarks } });
    console.log(`identity ${c.name}: ${c.outcome === 'VERIFY' ? 'VERIFIED' : 'REJECTED'}`);
  }

  // 3. Land register (Revenue Officer of the district)
  const parcelIds = {};
  for (const p of PARCELS) {
    try {
    const tok = officers[p.at.officer];
    const found = (await must('GET', `/citizen-services/land-register?search=${encodeURIComponent(p.ref)}&limit=5`, { token: tok })).items.find((x) => x.recordRefNumber === p.ref);
    if (found) { parcelIds[p.ref] = found.id; console.log(`parcel ${p.ref}: already recorded`); continue; }
    const created = await must('POST', '/citizen-services/land-register', {
      token: tok,
      body: { surveyNumber: p.survey, state: p.at.state, district: p.at.district, tehsil: p.at.tehsil, village: p.village, landType: p.type, areaHectares: p.area, recordSource: p.at.source, recordRefNumber: p.ref, spatialGeometry: plot(p.at.base, p.d, p.area), owners: p.owners, remarks: 'DEMO record: hypothetical owners; approximate demo boundary near the taluk town.' },
    });
    parcelIds[p.ref] = created.id;
    console.log(`parcel ${p.ref}: recorded (${p.village}, survey ${p.survey}, ${p.owners.length} owner(s))`);
    if (p.encumbrance) {
      await must('POST', `/citizen-services/land-register/${created.id}/encumbrances`, { token: tok, body: p.encumbrance });
      console.log(`  encumbrance ${p.encumbrance.referenceNumber} recorded`);
    }
    } catch (e) { console.log(`parcel ${p.ref}: SKIPPED (${e.message})`); }
  }

  // 4. Ownership claims by verified citizens, and the officer's decisions
  for (const p of PARCELS.filter((x) => x.claim)) {
    if (!parcelIds[p.ref]) { console.log(`claim on ${p.ref}: skipped (parcel not recorded)`); continue; }
    try {
    const c = CITIZENS.find((x) => x.key === p.claim.by);
    const tok = await login(emailOf(c), 'CITIZEN', CITIZEN_PASSWORD).catch(() => null);
    if (!tok) { console.log(`claim by ${c.name}: citizen cannot sign in (not verified?)`); continue; }
    const mine = await must('GET', '/citizen/ownership-claims', { token: tok });
    let claim = mine.find((x) => x.parcel?.surveyNumber === p.survey && x.parcel?.village === p.village && x.status !== 'WITHDRAWN');
    if (!claim) {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ state: p.at.state, district: p.at.district, tehsil: p.at.tehsil, village: p.village, surveyNumber: p.survey, claimantNote: `DEMO: ${p.claim.note}` })) fd.set(k, v);
      fd.set('evidence', PDF(`land record extract ${p.ref}`), 'demo-extract.pdf');
      claim = await must('POST', '/citizen/ownership-claims', { token: tok, form: fd });
      console.log(`claim by ${c.name} on ${p.ref}: filed ${claim.claimNumber}`);
    } else console.log(`claim by ${c.name} on ${p.ref}: exists (${claim.status})`);
    if (!p.claim.decide || (claim.status && claim.status !== 'PENDING')) continue;

    const off = officers[p.at.officer];
    let detail = await must('GET', `/citizen-services/ownership-claims/${claim.id}`, { token: admin });
    if (!detail.assignedOfficer) {
      const eligible = await must('GET', `/citizen-services/ownership-claims/${claim.id}/eligible-officers`, { token: admin });
      if (eligible[0]) await must('POST', `/citizen-services/ownership-claims/${claim.id}/assign`, { token: admin, body: { officerId: eligible[0].id } });
      detail = await must('GET', `/citizen-services/ownership-claims/${claim.id}`, { token: off });
    }
    if (p.claim.decide === 'VERIFY') {
      const owner = (detail.recordedOwners ?? []).find((o) => o.fullName === c.name);
      await must('POST', `/citizen-services/ownership-claims/${claim.id}/decision`, { token: off, body: { decision: 'VERIFY', landownerId: owner?.landownerId, remarks: 'DEMO: claimant matched to the recorded owner using the record extract and identity proof.' } });
    } else {
      await must('POST', `/citizen-services/ownership-claims/${claim.id}/decision`, { token: off, body: { decision: 'REJECT', remarks: 'DEMO: the claimant is not a recorded owner; inheritance must first be mutated in the record of rights.' } });
    }
    console.log(`  decided: ${p.claim.decide}`);
    } catch (e) { console.log(`claim on ${p.ref}: SKIPPED (${e.message})`); }
  }

  const ledger = await call('GET', '/citizen-services/ledger/verify', { token: admin });
  console.log(`ownership ledger: ${ledger.status === 200 ? JSON.stringify(ledger.body).slice(0, 160) : ledger.status}`);
  console.log(`\nDemo citizens sign in at /login (citizen) with password ${CITIZEN_PASSWORD}`);
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
