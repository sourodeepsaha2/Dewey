import { MigrationBuilder } from 'node-pg-migrate';

export async function up(pgm: MigrationBuilder): Promise<void> {
  // 1. Add plan, monthly_token_quota and rate_limit_rpm to organizations
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'organizations' AND column_name = 'plan'
      ) THEN
        ALTER TABLE organizations ADD COLUMN plan VARCHAR(50) NOT NULL DEFAULT 'starter';
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'organizations' AND column_name = 'monthly_token_quota'
      ) THEN
        ALTER TABLE organizations ADD COLUMN monthly_token_quota BIGINT NOT NULL DEFAULT 100000;
      END IF;

      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'organizations' AND column_name = 'rate_limit_rpm'
      ) THEN
        ALTER TABLE organizations ADD COLUMN rate_limit_rpm INTEGER NOT NULL DEFAULT 60;
      END IF;
    END
    $$;
  `);

  // 2. Create usage_events table
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS usage_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
      user_id UUID REFERENCES users(id) ON DELETE SET NULL,
      api_key_id UUID REFERENCES api_keys(id) ON DELETE SET NULL,
      event_type VARCHAR(50) NOT NULL,
      model VARCHAR(100) NOT NULL,
      prompt_tokens INTEGER NOT NULL DEFAULT 0,
      completion_tokens INTEGER NOT NULL DEFAULT 0,
      total_tokens INTEGER NOT NULL DEFAULT 0,
      cost_cents NUMERIC(12, 6) NOT NULL DEFAULT 0,
      cache_hit BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_usage_events_org_created ON usage_events(org_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_usage_events_event_type ON usage_events(event_type);

    ALTER TABLE usage_events ENABLE ROW LEVEL SECURITY;
    ALTER TABLE usage_events FORCE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS tenant_isolation_usage_events ON usage_events;
    CREATE POLICY tenant_isolation_usage_events ON usage_events
      FOR ALL
      TO rag_app
      USING (org_id = NULLIF(current_setting('app.current_org', true), '')::uuid)
      WITH CHECK (org_id = NULLIF(current_setting('app.current_org', true), '')::uuid);
  `);

  // 3. Create stripe_events table
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS stripe_events (
      id VARCHAR(255) PRIMARY KEY,
      event_type VARCHAR(100) NOT NULL,
      status VARCHAR(50) NOT NULL DEFAULT 'processed',
      payload JSONB,
      processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_stripe_events_processed_at ON stripe_events(processed_at);

    GRANT SELECT, INSERT, UPDATE, DELETE ON usage_events TO rag_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON stripe_events TO rag_app;
  `);
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.sql(`
    DROP TABLE IF EXISTS stripe_events CASCADE;
    DROP TABLE IF EXISTS usage_events CASCADE;
    ALTER TABLE organizations DROP COLUMN IF EXISTS rate_limit_rpm;
    ALTER TABLE organizations DROP COLUMN IF EXISTS monthly_token_quota;
    ALTER TABLE organizations DROP COLUMN IF EXISTS plan;
  `);
}
