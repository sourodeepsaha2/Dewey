import { getUsageService, UsageSummary } from '@dewey/shared';

export class UsageModuleService {
  constructor(private readonly usageService = getUsageService()) {}

  async getUsage(orgId: string): Promise<UsageSummary> {
    return this.usageService.getUsageSummary(orgId);
  }
}
