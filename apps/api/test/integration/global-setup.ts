import { resetTestSchema, resolveTestDatabaseUrl } from './test-database';

export default async function globalSetup(): Promise<void> {
  const url = resolveTestDatabaseUrl();
  await resetTestSchema(url);
  // Every test file (and the Nest app it boots) uses the isolated schema.
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
  // The specs sign in with the seed's documented development passwords. Pin them, so SEED_*
  // values in a developer's .env (used for their own database) never leak into the test seed.
  process.env.SEED_DEFAULT_PASSWORD = 'DevAdmin@NLAMS2026!';
  process.env.SEED_KA_ADMIN_PASSWORD = 'NLAMS@KA2026#Admin';
  process.env.SEED_MH_ADMIN_PASSWORD = 'NLAMS@MH2026#Admin';
}
