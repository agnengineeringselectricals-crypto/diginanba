import pg from "pg";
import { parse } from "csv-parse";
import { createReadStream } from "node:fs";

const connectionString = process.env.NEON_DATABASE_URL;
const file = process.argv[2];
if (!connectionString || !file) throw new Error("NEON_DATABASE_URL and input CSV path are required");

const pool = new pg.Pool({ connectionString, max: 2, ssl: { rejectUnauthorized: false } });
const client = await pool.connect();
const normalize = (value) => String(value ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^a-z0-9]+/g, "").trim();

let batch = [];
let readRows = 0;
let insertedStageRows = 0;
let skippedMissingName = 0;
let skippedMissingSourceId = 0;
let stagedMissingState = 0;
let stagedMissingDistrict = 0;

try {
  await client.query("BEGIN");
  await client.query(`
    CREATE TEMP TABLE pmgsy_habitation_import (
      source_record_id text NOT NULL,
      habitation_name text NOT NULL,
      habitation_name_normalized text NOT NULL,
      state_name text,
      district_name text,
      block_name text
    ) ON COMMIT DROP
  `);

  const parser = createReadStream(file).pipe(parse({
    columns: true, bom: true, skip_empty_lines: true, relax_quotes: true, trim: true
  }));

  for await (const row of parser) {
    readRows++;
    const name = String(row.HAB_NAME ?? "").trim();
    const state = String(row.STATE_NAME ?? "").trim() || null;
    const district = String(row.DISTRICT_NAME ?? "").trim() || null;
    if (!name) { skippedMissingName++; continue; }
    if (!row.SOURCE_RECORD_ID) { skippedMissingSourceId++; continue; }
    if (!state) stagedMissingState++;
    if (!district) stagedMissingDistrict++;
    batch.push([
      String(row.SOURCE_RECORD_ID),
      name,
      normalize(name),
      state,
      district,
      String(row.BLOCK_NAME ?? "").trim() || null
    ]);
    if (batch.length >= 500) {
      await insertStageBatch(client, batch);
      insertedStageRows += batch.length;
      batch = [];
      if (insertedStageRows % 50000 === 0) console.log(`Staged ${insertedStageRows} habitation records`);
    }
  }
  if (batch.length) {
    await insertStageBatch(client, batch);
    insertedStageRows += batch.length;
  }

  const imported = await client.query(`
    WITH pmgsy_state_ids AS (
      SELECT
        split_part(source_record_id, ':', 1) AS pmgsy_state_id,
        min(state_lgd_code) AS state_lgd_code,
        min(state_name) AS state_name
      FROM location_test.india_habitations
      WHERE source_name = 'PMGSY GIS habitations'
        AND state_lgd_code IS NOT NULL
        AND state_name IS NOT NULL
      GROUP BY split_part(source_record_id, ':', 1)
      HAVING count(DISTINCT state_lgd_code) = 1
    ),
    states AS (
      SELECT DISTINCT ON (regexp_replace(lower(state_name_en), '[^a-z0-9]+', '', 'g'))
        regexp_replace(lower(state_name_en), '[^a-z0-9]+', '', 'g') AS state_key,
        state_lgd_code, state_name_en
      FROM location_test.india_lgd_states
      ORDER BY regexp_replace(lower(state_name_en), '[^a-z0-9]+', '', 'g'), state_lgd_code
    ),
    districts AS (
      SELECT DISTINCT ON (
        state_lgd_code,
        regexp_replace(lower(district_name_en), '[^a-z0-9]+', '', 'g')
      )
        state_lgd_code,
        regexp_replace(lower(district_name_en), '[^a-z0-9]+', '', 'g') AS district_key,
        district_lgd_code
      FROM location_test.india_lgd_districts
      ORDER BY state_lgd_code,
        regexp_replace(lower(district_name_en), '[^a-z0-9]+', '', 'g'),
        district_lgd_code
    )
    INSERT INTO location_test.india_habitations (
      source_name, source_record_id, habitation_name, habitation_name_normalized,
      state_lgd_code, state_name, district_lgd_code, district_name,
      subdistrict_name, parent_village_name, pincode, latitude, longitude,
      source_url, source_release, hierarchy_match_status, search_aliases, imported_at, updated_at
    )
    SELECT
      'PMGSY GIS habitations',
      s.source_record_id,
      s.habitation_name,
      s.habitation_name_normalized,
      COALESCE(st.state_lgd_code, psm.state_lgd_code),
      COALESCE(s.state_name, psm.state_name),
      COALESCE(d.district_lgd_code, a.target_district_lgd_code),
      s.district_name,
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      'https://github.com/yashveeeeeeer/india-geodata/releases/download/admin/habitations/PMGSY_Habitations.parquet',
      'india-geodata admin/habitations snapshot; PMGSY_Habitations.parquet',
      CASE
        WHEN COALESCE(st.state_lgd_code, psm.state_lgd_code) IS NOT NULL
          AND COALESCE(d.district_lgd_code, a.target_district_lgd_code) IS NOT NULL
          THEN 'state_district_matched'
        WHEN COALESCE(st.state_lgd_code, psm.state_lgd_code) IS NOT NULL
          THEN 'state_matched_district_unmatched'
        ELSE 'unmatched'
      END,
      CASE WHEN s.block_name IS NULL THEN ARRAY[]::text[]
        ELSE ARRAY['PMGSY block: ' || s.block_name] END,
      now(),
      now()
    FROM (
      SELECT DISTINCT ON (source_record_id) *
      FROM pmgsy_habitation_import
      ORDER BY source_record_id, habitation_name, state_name, district_name
    ) s
    LEFT JOIN pmgsy_state_ids psm
      ON psm.pmgsy_state_id = split_part(s.source_record_id, ':', 1)
    LEFT JOIN states st
      ON st.state_key = regexp_replace(lower(COALESCE(s.state_name, psm.state_name)), '[^a-z0-9]+', '', 'g')
    LEFT JOIN districts d
      ON d.state_lgd_code = COALESCE(st.state_lgd_code, psm.state_lgd_code)
     AND d.district_key = regexp_replace(lower(s.district_name), '[^a-z0-9]+', '', 'g')
    LEFT JOIN location_test.india_habitation_district_aliases a
      ON a.state_lgd_code = COALESCE(st.state_lgd_code, psm.state_lgd_code)
     AND a.source_district_normalized = regexp_replace(lower(s.district_name), '[^a-z0-9]+', '', 'g')
    ON CONFLICT (source_name, source_record_id) DO UPDATE SET
      habitation_name = EXCLUDED.habitation_name,
      habitation_name_normalized = EXCLUDED.habitation_name_normalized,
      state_lgd_code = COALESCE(EXCLUDED.state_lgd_code, location_test.india_habitations.state_lgd_code),
      state_name = COALESCE(EXCLUDED.state_name, location_test.india_habitations.state_name),
      district_lgd_code = CASE
        WHEN location_test.india_habitations.parent_village_lgd_code IS NOT NULL
          THEN location_test.india_habitations.district_lgd_code
        ELSE COALESCE(EXCLUDED.district_lgd_code, location_test.india_habitations.district_lgd_code)
      END,
      district_name = CASE
        WHEN location_test.india_habitations.parent_village_lgd_code IS NOT NULL
          THEN location_test.india_habitations.district_name
        ELSE COALESCE(EXCLUDED.district_name, location_test.india_habitations.district_name)
      END,
      source_url = EXCLUDED.source_url,
      source_release = EXCLUDED.source_release,
      hierarchy_match_status = CASE
        WHEN location_test.india_habitations.parent_village_lgd_code IS NOT NULL
          THEN location_test.india_habitations.hierarchy_match_status
        WHEN location_test.india_habitations.district_lgd_code IS NOT NULL
          THEN location_test.india_habitations.hierarchy_match_status
        WHEN EXCLUDED.hierarchy_match_status = 'unmatched'
          AND location_test.india_habitations.hierarchy_match_status <> 'unmatched'
          THEN location_test.india_habitations.hierarchy_match_status
        ELSE EXCLUDED.hierarchy_match_status
      END,
      search_aliases = EXCLUDED.search_aliases,
      updated_at = now()
  `);

  const summary = await client.query(`
    SELECT count(*)::bigint AS total_rows,
      count(*) FILTER (WHERE hierarchy_match_status = 'state_district_matched')::bigint AS matched_state_district,
      count(*) FILTER (WHERE hierarchy_match_status = 'unmatched')::bigint AS unmatched,
      count(DISTINCT state_name)::int AS source_states,
      count(DISTINCT source_record_id)::bigint AS distinct_source_ids
    FROM location_test.india_habitations
    WHERE source_name = 'PMGSY GIS habitations'
  `);
  await client.query("COMMIT");
  console.log(JSON.stringify({
    source_rows_read: readRows,
    rows_staged: insertedStageRows,
    skipped_missing_name: skippedMissingName,
    skipped_missing_source_id: skippedMissingSourceId,
    staged_missing_state: stagedMissingState,
    staged_missing_district: stagedMissingDistrict,
    rows_upserted: imported.rowCount,
    totals: summary.rows[0]
  }));
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  client.release();
  await pool.end();
}

async function insertStageBatch(client, rows) {
  const values = [];
  const tuples = rows.map((row, index) => {
    const offset = index * 6;
    values.push(...row);
    return `(${Array.from({ length: 6 }, (_, i) => "$" + (offset + i + 1)).join(",")})`;
  });
  await client.query(`
    INSERT INTO pmgsy_habitation_import
      (source_record_id, habitation_name, habitation_name_normalized, state_name, district_name, block_name)
    VALUES ${tuples.join(",")}
  `, values);
}
