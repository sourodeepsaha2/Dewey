import { z } from 'zod';

export const updateOrgSettingsSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    piiRedactionEnabled: z.boolean().optional(),
  })
  .refine(data => data.name !== undefined || data.piiRedactionEnabled !== undefined, {
    message: 'At least one setting field must be provided',
  });

export type UpdateOrgSettingsInput = z.infer<typeof updateOrgSettingsSchema>;

export interface OrgSettings {
  id: string;
  name: string;
  slug: string;
  plan: string;
  monthlyTokenQuota: number;
  rateLimitRpm: number;
  maxDocuments: number;
  piiRedactionEnabled: boolean;
}
