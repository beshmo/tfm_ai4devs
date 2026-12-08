import { createTempDatabase, migrateDeploy } from "./database";

export default async function globalSetup(): Promise<void> {
  const url = await createTempDatabase();
  process.env.TEST_DATABASE_URL = url;
  migrateDeploy(url);
}
