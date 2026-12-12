/**
 * Periodic LGD synchronisation.
 *
 *   python scripts/lgd/lgd_tool.py fetch --out <dir>        # download + sha256-verify + convert
 *   npm run lgd:load -- --dir <dir> [--states 29,27] [--datasets states,districts] [--force] [--allow-mass-retire] [--yes]
 *
 * Schedule both lines (Windows Task Scheduler / cron) for periodic sync. The loader skips a
 * dataset whose snapshot identity was already loaded, so a weekly run is cheap when LGD is unchanged.
 *
 * Targets DATABASE_URL from apps/api/.env unless DATABASE_URL is already set. Writing to the
 * default (public) schema needs --yes; the host and schema are printed, credentials never are.
 */
import { PrismaClient } from '@prisma/client';
import { loadLgdSnapshot } from './lgd-loader';

// npm scripts run from apps/api, so this reads apps/api/.env; an already-set DATABASE_URL wins.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('dotenv').config({ quiet: true });

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const flag = (name: string) => process.argv.includes(`--${name}`);

async function main() {
  const dir = arg('dir');
  if (!dir) throw new Error('--dir <snapshot directory> is required');
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error('DATABASE_URL is not set');
  const url = new URL(raw);
  const schema = url.searchParams.get('schema') || 'public';
  console.log(`Target: ${url.hostname} / ${decodeURIComponent(url.pathname.slice(1))} / schema ${schema}`);
  if (schema === 'public' && !flag('yes')) {
    throw new Error('Refusing to write to the public schema without --yes');
  }

  const stateCodes = arg('states')
    ?.split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  const datasets = arg('datasets')
    ?.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const prisma = new PrismaClient();
  try {
    const results = await loadLgdSnapshot(prisma, {
      dir,
      stateCodes,
      datasets,
      force: flag('force'),
      allowMassRetire: flag('allow-mass-retire'),
      log: (l) => console.log(l),
    });
    if (results.some((r) => r.status === 'FAILED')) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
