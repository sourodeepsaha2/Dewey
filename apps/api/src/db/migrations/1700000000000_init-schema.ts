import { MigrationBuilder } from 'node-pg-migrate';
import fs from 'fs';
import path from 'path';

export async function up(pgm: MigrationBuilder): Promise<void> {
  const schemaPath = path.resolve(__dirname, '../schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  pgm.sql(schemaSql);
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.sql(`
    DROP FUNCTION IF EXISTS authenticate_api_key(TEXT);
    DROP TABLE IF EXISTS document_chunks CASCADE;
    DROP TABLE IF EXISTS documents CASCADE;
    DROP TABLE IF EXISTS api_keys CASCADE;
    DROP TABLE IF EXISTS refresh_tokens CASCADE;
    DROP TABLE IF EXISTS memberships CASCADE;
    DROP TABLE IF EXISTS organizations CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
    DROP TYPE IF EXISTS org_role CASCADE;
    DROP ROLE IF EXISTS rag_app;
  `);
}
