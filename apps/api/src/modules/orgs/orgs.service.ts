import { AppError } from '@dewey/shared';
import { IOrgsRepository, OrgsRepository } from './orgs.repository';
import { OrgSettings, UpdateOrgSettingsInput } from './orgs.schemas';

export class OrgsService {
  constructor(private readonly repository: IOrgsRepository = new OrgsRepository()) {}

  async getSettings(orgId: string): Promise<OrgSettings> {
    const settings = await this.repository.getSettings(orgId);
    if (!settings) {
      throw AppError.notFound('Organization not found');
    }
    return settings;
  }

  async updateSettings(orgId: string, input: UpdateOrgSettingsInput): Promise<OrgSettings> {
    const updated = await this.repository.updateSettings(orgId, input);
    if (!updated) {
      throw AppError.notFound('Organization not found');
    }
    return updated;
  }
}
