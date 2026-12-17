import { readFile } from "node:fs/promises";
import { createPool } from "mysql2/promise";

const connectionString = process.env.MYSQL_URL;
if (!connectionString) {
  throw new Error("MYSQL_URL must be set in the server environment before running this migration.");
}

const migrationUrl = new URL(
  "../mysql/migrations/20261116000100_website_analytics.sql",
  import.meta.url,
);
const migration = await readFile(migrationUrl, "utf8");
const statements = migration
  .split(/;\s*(?:\r?\n|$)/)
  .map((statement) => statement.trim())
  .filter(Boolean);
const pool = createPool(connectionString);

try {
  const connection = await pool.getConnection();
  try {
    for (const statement of statements) {
      await connection.query(statement);
    }
  } finally {
    connection.release();
  }
  console.log("MySQL analytics migration applied.");
} finally {
  await pool.end();
}
