import { LAND_RECORD_CONNECTORS, LandRecordConnectorRegistry } from './land-record-connectors';

describe('LandRecordConnectorRegistry', () => {
  const registry = (entry: object | null) =>
    new LandRecordConnectorRegistry({ landRecordIntegration: { findUnique: jest.fn().mockResolvedValue(entry) } } as never);

  it('ships with no State connector', () => {
    expect(LAND_RECORD_CONNECTORS).toHaveLength(0);
  });

  it('reports a State with no register entry as not integrated', async () => {
    await expect(registry(null).forState(29)).resolves.toEqual({ available: false, reason: 'NOT_INTEGRATED' });
  });

  it('does not use a State whose integration is not active with an authorisation reference', async () => {
    await expect(registry({ status: 'AUTHORIZED', authorizationReference: 'GO-1' }).forState(29)).resolves.toEqual({ available: false, reason: 'NOT_ACTIVE', status: 'AUTHORIZED' });
    await expect(registry({ status: 'ACTIVE', authorizationReference: null }).forState(29)).resolves.toEqual({ available: false, reason: 'NOT_ACTIVE', status: 'ACTIVE' });
  });

  it('reports an active State without a connector in this build', async () => {
    await expect(registry({ status: 'ACTIVE', authorizationReference: 'MoU-2026-01' }).forState(29)).resolves.toEqual({ available: false, reason: 'NO_CONNECTOR', status: 'ACTIVE' });
  });
});
