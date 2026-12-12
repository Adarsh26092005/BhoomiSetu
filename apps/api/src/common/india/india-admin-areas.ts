import { BadRequestException } from '@nestjs/common';
import { INDIA_ADMIN_AREAS, LGD_SNAPSHOT_DATE, type IndiaAdminArea } from './india-admin-areas.data';

export { INDIA_ADMIN_AREAS, LGD_SNAPSHOT_DATE, type IndiaAdminArea };

/** Case-, spacing-, "&"/"and"- and leading-"The"-insensitive key, so "jammu & kashmir " matches "Jammu and Kashmir". */
export const adminNameKey = (v: string) =>
  v.trim().toLowerCase().replace(/\s*&\s*/g, ' and ').replace(/^the\s+/, '').replace(/\s+/g, ' ');

const AREA_BY_KEY = new Map(INDIA_ADMIN_AREAS.map((a) => [adminNameKey(a.name), a]));

export function findAdminArea(state: string | null | undefined): IndiaAdminArea | undefined {
  return state ? AREA_BY_KEY.get(adminNameKey(state)) : undefined;
}

/** The LGD district record of a district name within a state, if it exists. */
export function findDistrict(state: string | null | undefined, district: string | null | undefined) {
  const area = findAdminArea(state);
  if (!area || !district) return undefined;
  const k = adminNameKey(district);
  return area.districts.find((d) => adminNameKey(d.name) === k);
}

/**
 * Validates a project's location against the Local Government Directory (LGD) list of States/UTs
 * and their districts and returns the official spellings and LGD codes. Routing and jurisdiction
 * match offices to projects by these names, so a misspelt state ("maharastra") would otherwise leave
 * the proposal with no reviewing officer.
 */
export function canonicalizeProjectLocation(
  state: string,
  districts: string[],
): { state: string; districts: string[]; lgdStateCode: number; lgdDistrictCodes: number[] } {
  const area = findAdminArea(state);
  if (!area) {
    throw new BadRequestException(
      `"${state}" is not a State or Union Territory of India. Choose one from the list (e.g. "Maharashtra").`,
    );
  }
  if (!Array.isArray(districts) || districts.length === 0) {
    throw new BadRequestException('Select at least one district for the project.');
  }
  const byKey = new Map(area.districts.map((d) => [adminNameKey(d.name), d]));
  const names: string[] = [];
  const codes: number[] = [];
  for (const d of districts) {
    const official = typeof d === 'string' ? byKey.get(adminNameKey(d)) : undefined;
    if (!official) {
      throw new BadRequestException(`"${d}" is not a district of ${area.name}. Choose districts from the list for ${area.name}.`);
    }
    if (!names.includes(official.name)) {
      names.push(official.name);
      codes.push(official.lgdCode);
    }
  }
  return { state: area.name, districts: names, lgdStateCode: area.lgdCode, lgdDistrictCodes: codes };
}
