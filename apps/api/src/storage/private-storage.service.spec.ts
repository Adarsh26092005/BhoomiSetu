import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createStorageDriverFromEnv } from './private-storage.service';

describe('createStorageDriverFromEnv', () => {
  it('uses Supabase when its settings are present', () => {
    const d = createStorageDriverFromEnv({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'k' });
    expect(d?.name).toBe('supabase');
  });

  it('uses a local private folder outside production when Supabase is not configured', () => {
    expect(createStorageDriverFromEnv({ NODE_ENV: 'development' })?.name).toBe('local');
  });

  it('refuses to store anything in production without private object storage', () => {
    expect(createStorageDriverFromEnv({ NODE_ENV: 'production' })).toBeNull();
    expect(createStorageDriverFromEnv({ NODE_ENV: 'production', CITIZEN_STORAGE_DRIVER: 'local' })).toBeNull();
    expect(createStorageDriverFromEnv({ CITIZEN_STORAGE_DRIVER: 'supabase' })).toBeNull();
  });
});

describe('local storage driver', () => {
  let root: string;
  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'nlams-storage-'));
  });
  afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it('stores, reads and deletes an object, and never overwrites one', async () => {
    const d = createStorageDriverFromEnv({ CITIZEN_STORAGE_DIR: root, CITIZEN_STORAGE_DRIVER: 'local' })!;
    const key = 'identity/7f9c2c1e-0000-4000-8000-000000000001.pdf';
    await d.put(key, Buffer.from('%PDF-a'), 'application/pdf');
    expect((await d.get(key)).toString()).toBe('%PDF-a');
    await expect(d.put(key, Buffer.from('%PDF-b'), 'application/pdf')).rejects.toThrow();
    await d.delete(key);
    await expect(d.get(key)).rejects.toThrow();
  });

  it('rejects keys that could escape the storage folder', async () => {
    const d = createStorageDriverFromEnv({ CITIZEN_STORAGE_DIR: root, CITIZEN_STORAGE_DRIVER: 'local' })!;
    for (const key of ['../x.pdf', 'identity/../../x.pdf', '/etc/x.pdf', 'identity/x.html', 'IDENTITY/x.pdf']) {
      await expect(d.put(key, Buffer.from('x'), 'application/pdf')).rejects.toThrow('Invalid storage key');
    }
  });
});
