import { createPool } from "mysql2/promise";
import type { Pool } from "mysql2/promise";

let pool: Pool | undefined;

export function getMysqlPool() {
  const connectionString = process.env["MYSQL_URL"];
  if (!connectionString) {
    throw new Error("Missing MYSQL_URL server environment variable.");
  }

  if (!pool) {
    pool = createPool(connectionString);
  }

  return pool;
}
