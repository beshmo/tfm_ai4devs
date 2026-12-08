import { dropTempDatabase } from "./database";

export default async function globalTeardown(): Promise<void> {
  const url = process.env.TEST_DATABASE_URL;
  if (url) await dropTempDatabase(url);
}
