import { MigrationBuilder } from 'node-pg-migrate';

export async function up(pgm: MigrationBuilder): Promise<void> {
  // Add pii_redaction_enabled to organizations table
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'organizations' AND column_name = 'pii_redaction_enabled'
      ) THEN
        ALTER TABLE organizations ADD COLUMN pii_redaction_enabled BOOLEAN NOT NULL DEFAULT false;
      END IF;
    END
    $$;
  `);
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.sql(`
    ALTER TABLE organizations DROP COLUMN IF EXISTS pii_redaction_enabled;
  `);
}
