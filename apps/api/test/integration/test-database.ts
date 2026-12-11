/**
 * Real-database integration test harness.
 *
 * Builds an ISOLATED PostgreSQL schema (default "nlams_test") inside the
 * database named by DATABASE_URL, from the current prisma/schema.prisma.
 * Your development data lives in the "public" schema and is never touched.
 *
 * Safety:
 *  - Refuses to run unless the target schema name ends in "_test".
 *  - Refuses to run when NODE_ENV=production.
 *  - Only the "_test" schema is dropped and recreated.
 *
 * Override with TEST_DATABASE_URL (must also point at a "*_test" schema or
 * database) to use a dedicated test database instead.
 */
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';

const API_ROOT = path.resolve(__dirname, '..', '..');
const TEST_SCHEMA = 'nlams_test';

export function resolveTestDatabaseUrl(): string {
  loadEnv({ path: path.join(API_ROOT, '.env') });
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error('DATABASE_URL (or TEST_DATABASE_URL) is required for integration tests');
  const url = new URL(base);
  url.searchParams.set('schema', TEST_SCHEMA);
  return url.toString();
}

export function assertSafeTestTarget(dbUrl: string): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run integration tests with NODE_ENV=production');
  }
  const url = new URL(dbUrl);
  const schema = url.searchParams.get('schema') || 'public';
  const database = url.pathname.replace(/^\//, '');
  if (!schema.endsWith('_test') && !database.endsWith('_test')) {
    throw new Error(
      `Refusing to reset "${database}" schema "${schema}": integration tests only run against a *_test schema or database.`,
    );
  }
  return schema;
}

/** Every migration directory, in the order `prisma migrate deploy` applies them. */
function migrationDirs(): string[] {
  const dir = path.join(API_ROOT, 'prisma', 'migrations');
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => path.join(dir, e.name))
    .sort((a, b) => path.basename(a).localeCompare(path.basename(b)));
}

function splitStatements(sql: string): string[] {
  return sql
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter((s) => s.length > 0)
    // Extensions and the public schema are shared database objects: leave them alone.
    .filter((s) => !/^CREATE (SCHEMA|EXTENSION)/i.test(s));
}

/**
 * Rebuilds the test schema by replaying the real migration files in order
 * (0_init baseline, then every later migration), so the tests run against the
 * exact SQL a real database would receive. Afterwards the result is compared
 * with prisma/schema.prisma; any drift fails the run.
 */
export async function resetTestSchema(dbUrl: string): Promise<void> {
  const schema = assertSafeTestTarget(dbUrl);
  if (!/^[a-z0-9_]+$/.test(schema)) throw new Error(`Unsafe schema name: ${schema}`);

  // One connection, so SET search_path applies to every statement below.
  const url = new URL(dbUrl);
  url.searchParams.set('connection_limit', '1');
  const prisma = new PrismaClient({ datasources: { db: { url: url.toString() } } });
  try {
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
    await prisma.$executeRawUnsafe(`SET search_path TO "${schema}"`);
    for (const dir of migrationDirs()) {
      for (const statement of splitStatements(fs.readFileSync(path.join(dir, 'migration.sql'), 'utf8'))) {
        try {
          await prisma.$executeRawUnsafe(statement);
        } catch (err) {
          throw new Error(`Migration ${path.basename(dir)} failed: ${(err as Error).message}`);
        }
      }
    }
  } finally {
    await prisma.$disconnect();
  }

  assertNoSchemaDrift(dbUrl);
}

/** Fails when the migrated test schema differs from prisma/schema.prisma. */
export function assertNoSchemaDrift(dbUrl: string): void {
  const prismaBin = path.join(API_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'prisma.cmd' : 'prisma');
  // The URL reaches Prisma through an environment variable, never the shell.
  const datasourceFile = path.join(os.tmpdir(), `nlams-drift-${process.pid}.prisma`);
  fs.writeFileSync(
    datasourceFile,
    'datasource db {\n  provider = "postgresql"\n  url = env("NLAMS_DRIFT_CHECK_URL")\n}\n',
  );
  try {
    const diff = execFileSync(
      prismaBin,
      ['migrate', 'diff', '--from-schema-datasource', datasourceFile, '--to-schema-datamodel', 'prisma/schema.prisma', '--script'],
      {
        cwd: API_ROOT,
        encoding: 'utf8',
        shell: process.platform === 'win32',
        stdio: ['ignore', 'pipe', 'ignore'],
        // DATABASE_URL too, so the datamodel side is read in the same (test) schema.
        env: { ...process.env, NLAMS_DRIFT_CHECK_URL: dbUrl, DATABASE_URL: dbUrl },
      },
    );
    const changes = splitStatements(diff);
    if (changes.length > 0) {
      throw new Error(
        'The migrations do not produce prisma/schema.prisma. Missing migration SQL:\n' + changes.join(';\n'),
      );
    }
  } finally {
    fs.rmSync(datasourceFile, { force: true });
  }
}
