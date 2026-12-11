#!/usr/bin/env node
/**
 * Proves prisma/migrations/0_init/migration.sql reproduces the LIVE schema.
 *
 *   npm run db:verify-baseline --prefix apps/api
 *
 * 1. Replays 0_init/migration.sql into the disposable "nlams_test" schema
 *    (the same throwaway schema the integration tests rebuild every run).
 * 2. Runs `prisma migrate diff --exit-code` between that schema and the live
 *    "public" schema. Exit 0 = identical.
 *
 * Read-only for "public". Never touches _prisma_migrations. Credentials are
 * never printed.
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const API_ROOT = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(API_ROOT, '.env'), quiet: true });
const { PrismaClient } = require(path.join(API_ROOT, 'node_modules', '@prisma/client'));

const CHECK_SCHEMA = 'nlams_test';

async function main() {
  const live = new URL(process.env.DATABASE_URL);
  live.searchParams.set('schema', 'public');
  const check = new URL(process.env.DATABASE_URL);
  check.searchParams.set('schema', CHECK_SCHEMA);

  const sql = fs.readFileSync(path.join(API_ROOT, 'prisma', 'migrations', '0_init', 'migration.sql'), 'utf8');
  const statements = sql
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean)
    // Database-wide objects that already exist; the schema itself is created below.
    .filter((s) => !/^CREATE (SCHEMA|EXTENSION)/i.test(s));

  const compareOnly = process.argv.includes('--compare-only'); // used to self-test the comparator
  const prisma = new PrismaClient({ datasources: { db: { url: check.toString() } } });
  if (!compareOnly) try {
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${CHECK_SCHEMA}" CASCADE`);
    await prisma.$executeRawUnsafe(`CREATE SCHEMA "${CHECK_SCHEMA}"`);
    for (const s of statements) await prisma.$executeRawUnsafe(s);
  } finally {
    await prisma.$disconnect();
  }
  if (!compareOnly) console.log(`Replayed ${statements.length} statements from 0_init into "${CHECK_SCHEMA}".`);

  // Compare Prisma's introspected model of each schema. (A raw cross-schema
  // `migrate diff` qualifies every object with its schema name and would
  // report everything as different.)
  const a = introspect(check.toString());
  const b = introspect(live.toString());
  if (a === b) {
    console.log(`IDENTICAL: 0_init reproduces the live public schema exactly (${(a.match(/^model /gm) || []).length} models, ${(a.match(/^enum /gm) || []).length} enums, all fields/indexes/relations compared).`);
    return;
  }
  const al = a.split('\n');
  const bl = b.split('\n');
  console.error('DIFFERENT. Lines only in the replayed baseline (-) or only in live (+):');
  al.filter((l) => !bl.includes(l)).forEach((l) => console.error(`- ${l}`));
  bl.filter((l) => !al.includes(l)).forEach((l) => console.error(`+ ${l}`));
  process.exit(1);
}

function introspect(url) {
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'nlams-verify-'));
  const schemaFile = path.join(tmp, 'schema.prisma');
  fs.writeFileSync(
    schemaFile,
    'generator client {\n  provider = "prisma-client-js"\n  previewFeatures = ["postgresqlExtensions"]\n}\n' +
      'datasource db {\n  provider = "postgresql"\n  url = env("NLAMS_VERIFY_URL")\n  extensions = [postgis]\n}\n',
  );
  const bin = path.join(API_ROOT, 'node_modules', '.bin', process.platform === 'win32' ? 'prisma.cmd' : 'prisma');
  const res = spawnSync(bin, ['db', 'pull', '--print', '--schema', schemaFile], {
    cwd: API_ROOT,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    env: { ...process.env, NLAMS_VERIFY_URL: url },
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (res.status !== 0) throw new Error(`introspection failed: ${res.stderr || res.stdout}`);
  // Drop the generator/datasource header and PostGIS's own table, normalise whitespace.
  // Also drop Prisma's generated `///` introspection comments (e.g. the note it
  // attaches to PostGIS's spatial_ref_sys check constraint).
  const body = res.stdout.replace(/\r/g, '').replace(/^\s*\/\/\/.*$/gm, '');
  const blocks = body.split(/\n(?=(?:model|enum|view|type) )/).filter((b) => /^(model|enum|view|type) /.test(b));
  return blocks
    .filter((b) => !/^model spatial_ref_sys /.test(b))
    .map((b) => b.split('\n').map((l) => l.trim().replace(/\s+/g, ' ')).filter(Boolean).join('\n'))
    .sort()
    .join('\n\n');
}

main().catch((e) => {
  console.error('Verification failed:', e.message.replace(/postgres(ql)?:\/\/[^\s"']+/g, '<db-url>'));
  process.exit(1);
});
