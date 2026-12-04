import { withTenant } from '@dewey/shared';
import { OrgSettings, UpdateOrgSettingsInput } from './orgs.schemas';

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  plan: string;
  monthly_token_quota: string | number;
  rate_limit_rpm: number;
  max_documents: number;
  pii_redaction_enabled: boolean;
}

function mapOrgRow(row: OrgRow): OrgSettings {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    plan: row.plan,
    monthlyTokenQuota: Number(row.monthly_token_quota),
    rateLimitRpm: row.rate_limit_rpm,
    maxDocuments: row.max_documents,
    piiRedactionEnabled: row.pii_redaction_enabled,
  };
}

export interface IOrgsRepository {
  getSettings(orgId: string): Promise<OrgSettings | null>;
  updateSettings(orgId: string, input: UpdateOrgSettingsInput): Promise<OrgSettings | null>;
}

export class OrgsRepository implements IOrgsRepository {
  async getSettings(orgId: string): Promise<OrgSettings | null> {
    return withTenant(orgId, async client => {
      const res = await client.query<OrgRow>(
        `SELECT id, name, slug, plan, monthly_token_quota, rate_limit_rpm, max_documents, pii_redaction_enabled
         FROM organizations
         WHERE id = $1`,
        [orgId],
      );
      const row = res.rows[0];
      return row ? mapOrgRow(row) : null;
    });
  }

  async updateSettings(orgId: string, input: UpdateOrgSettingsInput): Promise<OrgSettings | null> {
    return withTenant(orgId, async client => {
      const res = await client.query<OrgRow>(
        `UPDATE organizations
         SET name = COALESCE($2, name),
             pii_redaction_enabled = COALESCE($3, pii_redaction_enabled),
             updated_at = NOW()
         WHERE id = $1
         RETURNING id, name, slug, plan, monthly_token_quota, rate_limit_rpm, max_documents, pii_redaction_enabled`,
        [orgId, input.name ?? null, input.piiRedactionEnabled ?? null],
      );
      const row = res.rows[0];
      return row ? mapOrgRow(row) : null;
    });
  }
}
