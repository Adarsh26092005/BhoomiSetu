#!/usr/bin/env node
/**
 * Creates a verified, timestamped PostgreSQL custom-format backup of the
 * database in apps/api/.env (DATABASE_URL), OUTSIDE the Git repository.
 *
 *   npm run db:backup --prefix apps/api
 *
 * - Credentials are passed to pg_dump through environment variables and are
 *   never printed.
 * - The dump is verified with `pg_restore -l` and the table-of-contents is
 *   checked for core NLAMS tables. Exit code is non-zero if anything fails.
 * - Backup folder: NLAMS_BACKUP_DIR, default %USERPROFILE%\NLAMS-backups.
 * - pg_dump location: PG_BIN_DIR, default C:\Program Files\PostgreSQL\17\bin
 *   on Windows (otherwise pg_dump on PATH).
 */
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const API_ROOT = path.resolve(__dirname, '..');
require('dotenv').config({ path: path.join(API_ROOT, '.env'), quiet: true });

const raw = process.env.DATABASE_URL;
if (!raw) {
  console.error('DATABASE_URL is not set (apps/api/.env).');
  process.exit(1);
}
const url = new URL(raw);
const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
const host = url.hostname.replace(/^\[|\]$/g, '');

const binDir =
  process.env.PG_BIN_DIR ||
  (process.platform === 'win32' ? 'C:\\Program Files\\PostgreSQL\\17\\bin' : '');
const exe = (name) => (binDir ? path.join(binDir, process.platform === 'win32' ? `${name}.exe` : name) : name);

const backupDir = process.env.NLAMS_BACKUP_DIR || path.join(os.homedir(), 'NLAMS-backups');
const repoRoot = path.resolve(API_ROOT, '..', '..');
if (path.resolve(backupDir).toLowerCase().startsWith(repoRoot.toLowerCase())) {
  console.error('Refusing to write a backup inside the Git repository.');
  process.exit(1);
}
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
const file = path.join(backupDir, `${database}_${stamp}.dump`);

// libpq reads these; nothing secret appears on the command line or in output.
const env = {
  ...process.env,
  PGHOST: host,
  PGPORT: url.port || '5432',
  PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: database,
};

console.log(`Backing up database "${database}" on ${host === 'localhost' || host === '127.0.0.1' || host === '::1' ? 'this machine' : 'a REMOTE host'} ...`);
const dump = spawnSync(exe('pg_dump'), ['-Fc', '--no-owner', '--no-privileges', '-f', file], {
  env,
  encoding: 'utf8',
});
if (dump.status !== 0) {
  console.error('pg_dump failed:', (dump.stderr || dump.error?.message || '').replace(/password[^\s]*/gi, '***'));
  process.exit(1);
}

const list = spawnSync(exe('pg_restore'), ['-l', file], { encoding: 'utf8' });
if (list.status !== 0) {
  console.error('Verification failed: pg_restore -l could not read the dump.');
  process.exit(1);
}
const toc = list.stdout;
const required = ['users', 'organizations', 'approval_requests', 'auth_sessions', 'projects', 'parcels', 'audit_logs'];
const missing = required.filter((t) => !new RegExp(`TABLE DATA public ${t} `).test(toc));
if (missing.length) {
  console.error(`Verification failed: dump has no data section for: ${missing.join(', ')}`);
  process.exit(1);
}

const entries = toc.split('\n').filter((l) => /^\d+;/.test(l));
const count = (re) => entries.filter((l) => re.test(l)).length;
const size = fs.statSync(file).size;
console.log('Backup verified.');
console.log(`  file:           ${file}`);
console.log(`  size:           ${(size / 1024 / 1024).toFixed(2)} MB (${size} bytes)`);
console.log(`  TOC entries:    ${entries.length}`);
console.log(`  tables (data):  ${count(/ TABLE DATA /)}`);
console.log(`  indexes:        ${count(/ INDEX /)}`);
console.log(`  constraints:    ${count(/ (CONSTRAINT|FK CONSTRAINT) /)}`);
console.log(`  extensions:     ${[...new Set(entries.filter((l) => / EXTENSION /.test(l)).map((l) => l.split(' ').slice(-2, -1)[0]))].join(', ') || 'none'}`);
console.log(`Restore (into an EMPTY database only): pg_restore --no-owner -d <empty_db> "${file}"`);
