import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { promises as fs } from 'fs';
import * as path from 'path';

/**
 * Private object storage for citizen documents (identity proofs, deeds, registration evidence).
 *
 * Objects are never public. Callers keep only the opaque `storageKey` in the database and stream
 * downloads through an API route that checks authorization first, so no storage path, bucket URL
 * or signed URL is ever handed to a browser.
 *
 * Drivers (CITIZEN_STORAGE_DRIVER):
 *  - `supabase`: a private Supabase Storage bucket (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *    CITIZEN_STORAGE_BUCKET, default `citizen-documents`). The service key stays on the server.
 *  - `local`: a folder outside the web root (CITIZEN_STORAGE_DIR, default `<api working dir>/storage/private`),
 *    for development and tests only.
 * Unset: `supabase` when its settings are present, else `local` outside production. In production
 * without Supabase settings every storage call fails with 503 rather than storing files insecurely.
 */
export interface StorageDriver {
  readonly name: 'supabase' | 'local';
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

const KEY_PATTERN = /^[a-z0-9-]+(\/[a-z0-9-]+)*\.(pdf|jpg|png)$/;

function assertSafeKey(key: string): void {
  if (!KEY_PATTERN.test(key)) {
    throw new Error('Invalid storage key');
  }
}

class LocalDiskDriver implements StorageDriver {
  readonly name = 'local' as const;
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    assertSafeKey(key);
    const full = path.resolve(this.root, ...key.split('/'));
    if (!full.startsWith(path.resolve(this.root) + path.sep)) throw new Error('Invalid storage key');
    return full;
  }

  async put(key: string, body: Buffer): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, body, { flag: 'wx' }); // never overwrite an existing object
  }

  async get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  async delete(key: string): Promise<void> {
    await fs.rm(this.resolve(key), { force: true });
  }
}

class SupabaseStorageDriver implements StorageDriver {
  readonly name = 'supabase' as const;
  constructor(
    private readonly baseUrl: string,
    private readonly serviceKey: string,
    private readonly bucket: string,
  ) {}

  private objectUrl(key: string): string {
    assertSafeKey(key);
    return `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}/${key}`;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { Authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const res = await fetch(this.objectUrl(key), {
      method: 'POST',
      headers: this.headers({ 'Content-Type': contentType, 'x-upsert': 'false' }),
      body: new Uint8Array(body),
    });
    if (!res.ok) throw new Error(`Storage upload failed (HTTP ${res.status})`);
  }

  async get(key: string): Promise<Buffer> {
    const res = await fetch(this.objectUrl(key), { headers: this.headers() });
    if (!res.ok) throw new Error(`Storage download failed (HTTP ${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    const res = await fetch(
      `${this.baseUrl}/storage/v1/object/${encodeURIComponent(this.bucket)}`,
      {
        method: 'DELETE',
        headers: this.headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prefixes: [key] }),
      },
    );
    if (!res.ok) throw new Error(`Storage delete failed (HTTP ${res.status})`);
  }
}

export function createStorageDriverFromEnv(env: NodeJS.ProcessEnv = process.env): StorageDriver | null {
  const supabaseUrl = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const bucket = (env.CITIZEN_STORAGE_BUCKET || 'citizen-documents').trim();
  const requested = (env.CITIZEN_STORAGE_DRIVER || '').trim().toLowerCase();
  const isProduction = env.NODE_ENV === 'production';
  const localRoot =
    env.CITIZEN_STORAGE_DIR || path.resolve(process.cwd(), 'storage', 'private');

  const useSupabase = requested === 'supabase' || (!requested && !!supabaseUrl && !!serviceKey);
  if (useSupabase) {
    if (!supabaseUrl || !serviceKey) return null;
    return new SupabaseStorageDriver(supabaseUrl, serviceKey, bucket);
  }
  if (requested === 'local' || !requested) {
    // A local folder is for development and tests; production must use private object storage.
    if (isProduction) return null;
    return new LocalDiskDriver(localRoot);
  }
  return null;
}

@Injectable()
export class PrivateStorageService {
  private readonly logger = new Logger(PrivateStorageService.name);
  private readonly driver: StorageDriver | null;

  constructor() {
    this.driver = createStorageDriverFromEnv();
    if (this.driver) {
      this.logger.log(`Citizen document storage: ${this.driver.name} driver`);
    } else {
      this.logger.warn(
        'Citizen document storage is not configured (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY); uploads will be refused.',
      );
    }
  }

  get driverName(): string | null {
    return this.driver?.name ?? null;
  }

  private require(): StorageDriver {
    if (!this.driver) {
      throw new ServiceUnavailableException(
        'Document storage is not configured on this server. Please try again later.',
      );
    }
    return this.driver;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    const driver = this.require();
    try {
      await driver.put(key, body, contentType);
    } catch (err) {
      this.logger.error(`Storage put failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('The document could not be stored. Please try again.');
    }
  }

  async get(key: string): Promise<Buffer> {
    const driver = this.require();
    try {
      return await driver.get(key);
    } catch (err) {
      this.logger.error(`Storage get failed: ${(err as Error).message}`);
      throw new ServiceUnavailableException('The document could not be retrieved. Please try again.');
    }
  }

  /** Best-effort removal of an object whose database record was never committed. */
  async discard(key: string): Promise<void> {
    if (!this.driver) return;
    try {
      await this.driver.delete(key);
    } catch (err) {
      this.logger.warn(`Storage cleanup failed: ${(err as Error).message}`);
    }
  }
}
