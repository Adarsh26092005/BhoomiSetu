import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException } from '@nestjs/common';
import { canonicalizeProjectLocation, findAdminArea, findDistrict, INDIA_ADMIN_AREAS } from './india-admin-areas';

describe('India administrative areas (LGD)', () => {
  it('has all 28 states and 8 union territories, with unique LGD codes', () => {
    expect(INDIA_ADMIN_AREAS.filter((a) => a.type === 'STATE')).toHaveLength(28);
    expect(INDIA_ADMIN_AREAS.filter((a) => a.type === 'UNION_TERRITORY')).toHaveLength(8);
    const districtCodes = INDIA_ADMIN_AREAS.flatMap((a) => a.districts.map((d) => d.lgdCode));
    expect(new Set(INDIA_ADMIN_AREAS.map((a) => a.lgdCode)).size).toBe(36);
    expect(new Set(districtCodes).size).toBe(districtCodes.length);
    expect(districtCodes.length).toBeGreaterThan(700);
  });

  it('matches the web app list the dropdowns are built from', () => {
    const web = fs.readFileSync(path.resolve(__dirname, '../../../../web/src/data/indiaAdministrativeData.ts'), 'utf8');
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    for (const area of INDIA_ADMIN_AREAS) {
      expect(web).toContain(`lgdCode: ${area.lgdCode},\n    name: '${esc(area.name)}'`);
      for (const d of area.districts) expect(web).toContain(`{ code: 'LGD-${d.lgdCode}', lgdCode: ${d.lgdCode}, name: '${esc(d.name)}' }`);
    }
    const webDistrictCount = (web.match(/\{ code: 'LGD-\d+', lgdCode: \d+, name: '/g) ?? []).length;
    expect(INDIA_ADMIN_AREAS.reduce((n, a) => n + a.districts.length, 0)).toBe(webDistrictCount);
  });

  it('returns official spellings and LGD codes for case, spacing and "&" variants', () => {
    expect(canonicalizeProjectLocation(' maharashtra ', ['pune', 'RAIGAD', 'Pune'])).toEqual({
      state: 'Maharashtra',
      districts: ['Pune', 'Raigad'],
      lgdStateCode: 27,
      lgdDistrictCodes: [490, 491],
    });
    expect(findAdminArea('Jammu & Kashmir')?.name).toBe('Jammu and Kashmir');
    expect(findAdminArea('The Dadra and Nagar Haveli and Daman and Diu')?.lgdCode).toBe(38);
    expect(findDistrict('Karnataka', 'bengaluru urban')).toEqual({ lgdCode: 525, name: 'Bengaluru Urban' });
  });

  it('rejects a misspelt state', () => {
    expect(() => canonicalizeProjectLocation('maharastra', ['pune'])).toThrow(BadRequestException);
  });

  it('rejects a district from another state, an unknown district, or none', () => {
    expect(() => canonicalizeProjectLocation('Maharashtra', ['Bengaluru Urban'])).toThrow(/not a district of Maharashtra/);
    expect(() => canonicalizeProjectLocation('Karnataka', ['Bengaluru'])).toThrow(BadRequestException);
    expect(() => canonicalizeProjectLocation('Karnataka', [])).toThrow(/at least one district/);
  });
});
