#!/usr/bin/env node
/**
 * Read-only fingerprint of every table in the "public" schema:
 * row count + md5 of all rows (ordered), so two runs prove whether any data
 * changed. Usage: node scripts/db-fingerprint.js [out.json] [--compare before.json]
 */
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { PrismaClient } = require(path.join(__dirname, '..', 'node_modules', '@prisma/client'));

(async () => {
  const p = new PrismaClient();
  const tables = await p.$queryRawUnsafe(
    `select tablename from pg_tables where schemaname='public' order by tablename`,
  );
  const fp = {};
  for (const { tablename } of tables) {
    const r = await p.$queryRawUnsafe(
      `select count(*)::int n, coalesce(md5(string_agg(t::text, '|' order by t::text)), '') h from public."${tablename}" t`,
    );
    fp[tablename] = { rows: r[0].n, md5: r[0].h };
  }
  await p.$disconnect();
  const args = process.argv.slice(2);
  const out = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--compare');
  if (out) fs.writeFileSync(out, JSON.stringify(fp, null, 2));
  const ci = args.indexOf('--compare');
  if (ci >= 0) {
    const before = JSON.parse(fs.readFileSync(args[ci + 1], 'utf8'));
    const names = [...new Set([...Object.keys(before), ...Object.keys(fp)])].sort();
    let changed = 0;
    for (const t of names) {
      const a = before[t], b = fp[t];
      if (!a) { console.log(`NEW TABLE   ${t} (rows ${b.rows})`); changed++; continue; }
      if (!b) { console.log(`MISSING     ${t}`); changed++; continue; }
      if (a.md5 !== b.md5 || a.rows !== b.rows) { console.log(`CHANGED     ${t}: rows ${a.rows} -> ${b.rows}`); changed++; }
    }
    console.log(changed ? `${changed} table(s) differ; ${names.length - changed} identical.` : `All ${names.length} tables identical.`);
  } else {
    console.log(`Fingerprinted ${Object.keys(fp).length} tables.`);
  }
})().catch((e) => { console.error('fingerprint failed:', e.message); process.exit(1); });
