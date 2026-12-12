import { BadRequestException } from '@nestjs/common';
import { validateParcelGeometry } from './geometry';
import { canonicalJson, LEDGER_GENESIS_HASH, ledgerHash, OwnershipLedgerService } from './ownership-ledger.service';
import { createHash } from 'crypto';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

describe('canonicalJson', () => {
  it('sorts keys at every level and drops undefined', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: undefined } })).toBe('{"a":{"d":[3,{"y":2,"z":1}]},"b":1}');
  });
  it('hashes the same data identically whatever the key order', () => {
    expect(ledgerHash(LEDGER_GENESIS_HASH, 1, 'X', { a: 1, b: 2 })).toBe(ledgerHash(LEDGER_GENESIS_HASH, 1, 'X', { b: 2, a: 1 }));
    expect(ledgerHash(LEDGER_GENESIS_HASH, 1, 'X', { a: 1 })).not.toBe(ledgerHash(LEDGER_GENESIS_HASH, 2, 'X', { a: 1 }));
  });
});

describe('OwnershipLedgerService.verify', () => {
  function chain(n: number) {
    const rows: Array<{ sequence: number; eventType: string; payload: object; payloadHash: string; prevHash: string; hash: string }> = [];
    let prev = LEDGER_GENESIS_HASH;
    for (let i = 1; i <= n; i++) {
      const payload = { parcelId: `p${i}`, share: i * 10 };
      const hash = ledgerHash(prev, i, 'PARCEL_RECORDED', payload);
      rows.push({ sequence: i, eventType: 'PARCEL_RECORDED', payload, payloadHash: sha(canonicalJson(payload)), prevHash: prev, hash });
      prev = hash;
    }
    return rows;
  }
  const serviceOver = (rows: ReturnType<typeof chain>) =>
    new OwnershipLedgerService({
      ownershipLedger: {
        findMany: jest.fn(({ where }: { where: { sequence: { gt: number } } }) =>
          Promise.resolve(rows.filter((r) => r.sequence > where.sequence.gt).slice(0, 500)),
        ),
      },
    } as never);

  it('accepts an intact chain', async () => {
    await expect(serviceOver(chain(5)).verify()).resolves.toMatchObject({ valid: true, entriesChecked: 5 });
  });

  it('accepts an empty ledger', async () => {
    await expect(serviceOver([]).verify()).resolves.toEqual({ valid: true, entriesChecked: 0, lastHash: null });
  });

  it('reports an altered payload at the entry that was changed', async () => {
    const rows = chain(5);
    rows[2].payload = { parcelId: 'p3', share: 99 };
    await expect(serviceOver(rows).verify()).resolves.toMatchObject({ valid: false, brokenAt: 3, entriesChecked: 2 });
  });

  it('reports a deleted entry as a sequence gap', async () => {
    const rows = chain(5);
    rows.splice(1, 1);
    const res = await serviceOver(rows).verify();
    expect(res).toMatchObject({ valid: false, brokenAt: 3 });
    expect((res as { problems: string[] }).problems.join()).toMatch(/sequence gap/);
  });

  it('reports a re-hashed entry because the next link no longer matches', async () => {
    const rows = chain(4);
    rows[1].payload = { parcelId: 'p2', share: 1 };
    rows[1].payloadHash = sha(canonicalJson(rows[1].payload));
    rows[1].hash = ledgerHash(rows[1].prevHash, 2, 'PARCEL_RECORDED', rows[1].payload);
    await expect(serviceOver(rows).verify()).resolves.toMatchObject({ valid: false, brokenAt: 3 });
  });
});

describe('validateParcelGeometry', () => {
  const square = [
    [77.6, 12.9],
    [77.601, 12.9],
    [77.601, 12.901],
    [77.6, 12.901],
    [77.6, 12.9],
  ];

  it('accepts a closed polygon in India and computes the outer-ring centroid', () => {
    const r = validateParcelGeometry({ type: 'Polygon', coordinates: [square] });
    expect(r.geometry.type).toBe('Polygon');
    expect(r.centroid).toEqual({ lat: 12.9005, lng: 77.6005 });
  });

  it('accepts a MultiPolygon', () => {
    expect(validateParcelGeometry({ type: 'MultiPolygon', coordinates: [[square]] }).geometry.type).toBe('MultiPolygon');
  });

  it.each([
    ['not a polygon', { type: 'Point', coordinates: [77.6, 12.9] }],
    ['open ring', { type: 'Polygon', coordinates: [square.slice(0, 4)] }],
    ['too few positions', { type: 'Polygon', coordinates: [[square[0], square[1], square[0]]] }],
    ['outside India (lat/lng swapped)', { type: 'Polygon', coordinates: [square.map(([a, b]) => [b, a])] }],
    ['non-numeric position', { type: 'Polygon', coordinates: [[...square.slice(0, 4), ['x', 1]]] }],
    ['null', null],
  ])('rejects %s', (_label, geometry) => {
    expect(() => validateParcelGeometry(geometry)).toThrow(BadRequestException);
  });
});
