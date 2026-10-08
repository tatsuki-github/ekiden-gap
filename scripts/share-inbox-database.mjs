// Run with Node >= 20.12: node scripts/share-inbox-database.mjs /path/to/INBOX
// Credentials and backups stay local; this never deletes or modifies source data.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv, isDeepStrictEqual } from "node:util";
import pg from "pg";

const inbox = resolve(process.argv[2] || "../INBOX");
const target = parseEnv(readFileSync(`${inbox}/.secret/supabase.env`, "utf8"));
const admin = parseEnv(readFileSync(`${inbox}/.secret/knowledge-admin.env`, "utf8"));
const sourceText = readFileSync(".env.local", "utf8");
const source = parseEnv(sourceText);
const primaryKeys = {
  races: "id", teams: "id", observers: "id", measurement_sessions: "id", measurement_records: "id",
  device_profiles: "device_id", device_observers: "device_id,race_id", race_presets: "id",
  blocked_devices: "device_id", blocked_observers: "observer_id",
};
const tables = Object.keys(primaryKeys);
if (target.SUPABASE_PROJECT_REF !== "fjiphdqfbpixumcxgufv") throw new Error("Unexpected INBOX project");
if (source.NEXT_PUBLIC_SUPABASE_URL === target.SUPABASE_URL) throw new Error("Already using INBOX; migration refused");
if (!target.SUPABASE_PUBLISHABLE_KEY.startsWith("sb_publishable_")) throw new Error("Expected a publishable key");

async function snapshot() {
  const data = {};
  for (const table of tables) {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      const response = await fetch(`${source.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${table}?select=*&order=${primaryKeys[table]}&offset=${offset}&limit=500`, {
        headers: { apikey: source.NEXT_PUBLIC_SUPABASE_ANON_KEY },
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw new Error(`Source ${table} HTTP ${response.status}`);
      const page = await response.json();
      rows.push(...page);
      if (page.length < 500) break;
    }
    data[table] = rows;
  }
  return data;
}

const data = await snapshot();
mkdirSync(".secret", { mode: 0o700, recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
writeFileSync(`.secret/source-${stamp}.env`, sourceText, { mode: 0o600, flag: "wx" });
writeFileSync(`.secret/source-${stamp}.json`, JSON.stringify(data), { mode: 0o600, flag: "wx" });

const url = new URL(admin.KNOWLEDGE_ADMIN_DATABASE_URL);
for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey", "ssl"]) url.searchParams.delete(key);
const db = new pg.Client({
  connectionString: url.toString(),
  ssl: { rejectUnauthorized: true, ca: readFileSync(`${inbox}/knowledge-api/certs/supabase-ca.crt`, "utf8") },
  connectionTimeoutMillis: 10000,
});
try {
  await db.connect();
  await db.query("begin");
  await db.query("select pg_advisory_xact_lock(610080001)");
  await db.query(readFileSync("supabase/shared/001_ekiden.sql", "utf8"));
  await db.query(readFileSync("supabase/shared/002_main_features.sql", "utf8"));
  for (const table of tables) {
    const columns = (await db.query("select column_name from information_schema.columns where table_schema='ekiden' and table_name=$1 order by ordinal_position", [table])).rows.map((r) => r.column_name);
    const unknown = Object.keys(data[table][0] || {}).filter((k) => !columns.includes(k));
    if (unknown.length) throw new Error(`Unmapped columns in ${table}: ${unknown.join(", ")}`);
    if (data[table].length) {
      const fields = Object.keys(data[table][0]);
      const quoted = fields.map((f) => `"${f}"`).join(",");
      await db.query(`insert into ekiden.${table} (${quoted}) select ${quoted} from jsonb_populate_recordset(null::ekiden.${table}, $1::jsonb)`, [JSON.stringify(data[table])]);
      // JSON preserves timestamp microseconds, which pg's default Date parser drops.
      const copy = (await db.query(`select to_jsonb(t) as data from ekiden.${table} t order by ${primaryKeys[table]}`)).rows.map((row) => row.data);
      if (!isDeepStrictEqual(data[table], copy)) throw new Error(`Readback mismatch: ${table}`);
    }
    console.log(`${table}: ${data[table].length} rows verified`);
  }
  if (!isDeepStrictEqual(data, await snapshot())) throw new Error("Source changed during migration; retry when measurements are idle");
  await db.query("notify pgrst, 'reload schema'");
  await db.query("commit");
  console.log("Shared database committed. Add ekiden to Data API exposed schemas, then switch .env.local and rebuild.");
} catch (error) {
  await db.query("rollback").catch(() => {});
  // Avoid logging connection strings or user data from pg error details.
  console.error("Migration failed:", error.code || error.name);
  process.exitCode = 1;
} finally {
  await db.end();
}
