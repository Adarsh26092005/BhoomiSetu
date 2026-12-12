import { buildVillageBlockIndex, displayStateName, mapDataset, orderParentsFirst, unitId } from './lgd-mapping';

describe('LGD mapping', () => {
  const states = [
    { state_code: '29', state_version: '2', state_name: 'Karnataka', state_name_local: 'ಕರ್ನಾಟಕ', state_census_2001_code: '29', state_census_2011_code: '29', state_or_ut: 'S' },
    { state_code: '38', state_version: '1', state_name: 'The Dadra And Nagar Haveli And Daman And Diu', state_name_local: null, state_census_2001_code: '0', state_census_2011_code: null, state_or_ut: 'U' },
  ];

  it('maps states with category and drops zero census codes', () => {
    const { rows, rejected } = mapDataset('states', states, new Set());
    expect(rejected).toEqual([]);
    expect(rows.map((r) => r.id)).toEqual(['STATE:29', 'STATE:38']);
    expect(rows[0]).toMatchObject({ level: 'STATE', lgdCode: 29, stateCode: 29, category: 'STATE', nameLocal: 'ಕರ್ನಾಟಕ', census2011Code: '29', parentId: null });
    expect(rows[1]).toMatchObject({ category: 'UNION_TERRITORY', census2001Code: null });
    expect(rows[0].contentHash).toMatch(/^[0-9a-f]{32}$/);
  });

  it('rejects a record whose parent is not a known unit instead of guessing', () => {
    const { rows, rejected } = mapDataset(
      'districts',
      [
        { district_code: '525', district_name: 'Bengaluru Urban', state_code: '29' },
        { district_code: '9999', district_name: 'Nowhere', state_code: '99' },
        { district_code: 'x', district_name: 'Bad', state_code: '29' },
      ],
      new Set([unitId('STATE', 29)]),
    );
    expect(rows.map((r) => r.id)).toEqual(['DISTRICT:525']);
    expect(rows[0]).toMatchObject({ parentId: 'STATE:29', districtCode: 525 });
    expect(rejected.map((r) => r.reason)).toEqual([expect.stringContaining('missing'), expect.stringContaining('STATE:99')]);
  });

  it('keeps the highest version when a code is published twice', () => {
    const { rows, duplicates } = mapDataset(
      'subdistricts',
      [
        { subdistrict_code: '5562', subdistrict_version: '1', subdistrict_name: 'Old Name', district_code: '525', state_code: '29' },
        { subdistrict_code: '5562', subdistrict_version: '3', subdistrict_name: 'Anekal', district_code: '525', state_code: '29' },
        { subdistrict_code: '5562', subdistrict_version: '2', subdistrict_name: 'Middle', district_code: '525', state_code: '29' },
      ],
      new Set(['DISTRICT:525']),
    );
    expect(duplicates).toBe(2);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: 'Anekal', version: 3 });
  });

  it('attaches block and gram panchayat to villages from villages_by_blocks', () => {
    const index = buildVillageBlockIndex([
      { village_code: '612345', block_code: '5100', local_body_code: '220011' },
      { village_code: '612345', block_code: '5099', local_body_code: '220010' },
      { village_code: '612346', block_code: '0', local_body_code: '0' },
    ]);
    const { rows } = mapDataset(
      'villages',
      [
        { village_code: '612345', village_version: '1', village_name: 'Sample', village_status: 'Inhabitant', village_category: 'Revenue', subdistrict_code: '5562', district_code: '525', state_code: '29', village_census_2011_code: '612345' },
        { village_code: '612346', village_version: '1', village_name: 'Other', subdistrict_code: '5562', district_code: '525', state_code: '29' },
      ],
      new Set(['SUBDISTRICT:5562']),
      index,
    );
    expect(rows[0]).toMatchObject({ parentId: 'SUBDISTRICT:5562', blockCode: 5099, panchayatCode: 220010, category: 'Inhabitant / Revenue' });
    expect(rows[1]).toMatchObject({ blockCode: null, panchayatCode: null, category: null });
  });

  it('parents panchayats on higher panchayats or the state and orders parents first', () => {
    const { rows, rejected } = mapDataset(
      'pri_local_bodies',
      [
        { local_body_code: '3', local_body_name: 'GP', local_body_type_name: 'Village Panchayat', parent_local_body_code: '2', state_code: '29' },
        { local_body_code: '2', local_body_name: 'TP', local_body_type_name: 'Taluk Panchayat', parent_local_body_code: '1', state_code: '29' },
        { local_body_code: '1', local_body_name: 'ZP', local_body_type_name: 'District Panchayat', parent_local_body_code: '0', state_code: '29' },
        { local_body_code: '4', local_body_name: 'Orphan', parent_local_body_code: '77', state_code: '29' },
      ],
      new Set(['STATE:29']),
    );
    expect(rejected).toEqual([{ code: '4', reason: expect.stringContaining('PANCHAYAT:77') }]);
    expect(rows.map((r) => r.id)).toEqual(['PANCHAYAT:1', 'PANCHAYAT:2', 'PANCHAYAT:3']);
    expect(rows[0].parentId).toBe('STATE:29');
  });

  it('rejects a panchayat whose parent panchayat was itself rejected', () => {
    const { rows, rejected } = mapDataset(
      'pri_local_bodies',
      [
        { local_body_code: '10', local_body_name: 'Samiti', parent_local_body_code: '404', state_code: '19' },
        { local_body_code: '11', local_body_name: 'GP under it', parent_local_body_code: '10', state_code: '19' },
        { local_body_code: '12', local_body_name: 'GP under that', parent_local_body_code: '11', state_code: '19' },
      ],
      new Set(['STATE:19']),
    );
    expect(rows).toEqual([]);
    expect(rejected.map((r) => r.code).sort()).toEqual(['10', '11', '12']);
  });

  it('gives an unchanged record the same hash and a changed one a different hash', () => {
    const a = mapDataset('states', states, new Set()).rows[0].contentHash;
    const b = mapDataset('states', states, new Set()).rows[0].contentHash;
    const c = mapDataset('states', [{ ...states[0], state_name: 'Karnataka State' }], new Set()).rows[0].contentHash;
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it('orders a chain regardless of input order', () => {
    const mk = (id: string, parentId: string | null) => ({ id, parentId }) as never;
    expect(orderParentsFirst([mk('c', 'b'), mk('b', 'a'), mk('a', null)]).map((r: { id: string }) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('shows LGD state names as people write them', () => {
    expect(displayStateName('The Dadra And Nagar Haveli And Daman And Diu')).toBe('Dadra and Nagar Haveli and Daman and Diu');
    expect(displayStateName('Karnataka')).toBe('Karnataka');
  });

  it('refuses an unknown dataset', () => {
    expect(() => mapDataset('nonsense', [], new Set())).toThrow('Unknown LGD dataset');
  });
});
