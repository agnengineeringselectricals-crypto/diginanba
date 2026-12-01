import pg from "pg";
import { parse } from "csv-parse";
import { createReadStream } from "node:fs";

const connectionString = process.env.NEON_DATABASE_URL;
const file = process.argv[2];
const observedOn = process.argv[3];
const sha256 = process.argv[4];
const sourceUrl = process.argv[5];
if (!connectionString || !file || !observedOn || !sha256 || !sourceUrl) {
  throw new Error("NEON_DATABASE_URL, CSV path, observed date, SHA-256 and source URL are required");
}

const pool = new pg.Pool({ connectionString, max: 2, ssl: { rejectUnauthorized: false } });
const client = await pool.connect();
let batch = [];
let readRows = 0;
let stagedRows = 0;

try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TEMP TABLE lgd_village_import (
      village_lgd_code text NOT NULL,
      village_version integer,
      village_name text NOT NULL,
      village_name_local text,
      village_status text,
      village_category text NOT NULL,
      remark text,
      state_lgd_code text NOT NULL,
      state_name text NOT NULL,
      district_lgd_code text NOT NULL,
      district_name text NOT NULL,
      subdistrict_lgd_code text NOT NULL,
      subdistrict_name text NOT NULL,
      census_2001_code text,
      census_2011_code text
    ) ON COMMIT DROP
  `);

  const parser = createReadStream(file).pipe(parse({
    columns: true, bom: true, skip_empty_lines: true, relax_quotes: true, trim: true
  }));

  for await (const row of parser) {
    readRows++;
    const villageCode = String(row.village_code ?? "").trim();
    const villageName = String(row.village_name ?? "").trim();
    if (!villageCode || !villageName) continue;
    batch.push([
      villageCode,
      numberOrNull(row.village_version),
      villageName,
      clean(row.village_name_local),
      clean(row.village_status),
      clean(row.village_category) ?? "UNSPECIFIED",
      clean(row.remark),
      String(row.state_code ?? "").trim(),
      String(row.state_name ?? "").trim(),
      String(row.district_code ?? "").trim(),
      String(row.district_name ?? "").trim(),
      String(row.subdistrict_code ?? "").trim(),
      String(row.subdistrict_name ?? "").trim(),
      clean(row.village_census_2001_code),
      clean(row.village_census_2011_code)
    ]);
    if (batch.length >= 500) {
      await insertBatch(client, batch);
      stagedRows += batch.length;
      batch = [];
      if (stagedRows % 50000 === 0) console.log(`Staged ${stagedRows} LGD village rows`);
    }
  }
  if (batch.length) {
    await insertBatch(client, batch);
    stagedRows += batch.length;
  }

  const result = await client.query(`
    INSERT INTO location_test.india_lgd_villages_current (
      village_lgd_code, village_version, village_name, village_name_local,
      village_status, village_category, remark, state_lgd_code, state_name,
      district_lgd_code, district_name, subdistrict_lgd_code, subdistrict_name,
      census_2001_code, census_2011_code, source_observed_on, source_sha256, source_url, imported_at
    )
    SELECT DISTINCT ON (village_lgd_code, village_category)
      village_lgd_code, village_version, village_name, village_name_local,
      village_status, village_category, remark, state_lgd_code, state_name,
      district_lgd_code, district_name, subdistrict_lgd_code, subdistrict_name,
      census_2001_code, census_2011_code, $1::date, $2, $3, now()
    FROM lgd_village_import
    ORDER BY village_lgd_code, village_category, village_version DESC NULLS LAST
    ON CONFLICT (village_lgd_code, village_category, source_observed_on) DO UPDATE SET
      village_version = EXCLUDED.village_version,
      village_name = EXCLUDED.village_name,
      village_name_local = EXCLUDED.village_name_local,
      village_status = EXCLUDED.village_status,
      remark = EXCLUDED.remark,
      state_lgd_code = EXCLUDED.state_lgd_code,
      state_name = EXCLUDED.state_name,
      district_lgd_code = EXCLUDED.district_lgd_code,
      district_name = EXCLUDED.district_name,
      subdistrict_lgd_code = EXCLUDED.subdistrict_lgd_code,
      subdistrict_name = EXCLUDED.subdistrict_name,
      census_2001_code = EXCLUDED.census_2001_code,
      census_2011_code = EXCLUDED.census_2011_code,
      source_sha256 = EXCLUDED.source_sha256,
      source_url = EXCLUDED.source_url,
      imported_at = now()
  `, [observedOn, sha256, sourceUrl]);

  const summary = await client.query(`
    SELECT source_observed_on, count(*)::bigint AS rows,
      count(DISTINCT state_lgd_code)::int AS states,
      count(DISTINCT district_lgd_code)::int AS districts,
      count(DISTINCT subdistrict_lgd_code)::int AS subdistricts
    FROM location_test.india_lgd_villages_current
    WHERE source_observed_on = $1::date
    GROUP BY source_observed_on
  `, [observedOn]);
  await client.query("COMMIT");
  console.log(JSON.stringify({
    source_rows_read: readRows,
    rows_staged: stagedRows,
    rows_upserted: result.rowCount,
    snapshot: summary.rows[0] ?? null
  }));
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  client.release();
  await pool.end();
}

function clean(value) {
  const text = String(value ?? "").trim();
  return text && !["NULL", "NA", "N/A"].includes(text.toUpperCase()) ? text : null;
}
function numberOrNull(value) {
  const text = clean(value);
  if (!text) return null;
  const parsed = Number(text);
  return Number.isInteger(parsed) ? parsed : null;
}
async function insertBatch(client, rows) {
  const values = [];
  const tuples = rows.map((row, index) => {
    const offset = index * 15;
    values.push(...row);
    return `(${Array.from({ length: 15 }, (_, i) => "$" + (offset + i + 1)).join(",")})`;
  });
  await client.query(`
    INSERT INTO lgd_village_import (
      village_lgd_code, village_version, village_name, village_name_local,
      village_status, village_category, remark, state_lgd_code, state_name,
      district_lgd_code, district_name, subdistrict_lgd_code, subdistrict_name,
      census_2001_code, census_2011_code
    ) VALUES ${tuples.join(",")}
  `, values);
}
