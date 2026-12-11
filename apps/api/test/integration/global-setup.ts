import { resetTestSchema, resolveTestDatabaseUrl } from './test-database';

export default async function globalSetup(): Promise<void> {
  const url = resolveTestDatabaseUrl();
  await resetTestSchema(url);
  // Every test file (and the Nest app it boots) uses the isolated schema.
  process.env.DATABASE_URL = url;
  process.env.NODE_ENV = 'test';
}
