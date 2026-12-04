## Summary

<!-- Describe the problem solved and high-level changes made -->

## Checklist

- [ ] Tenant-scoped queries run inside `withTenant(orgId, ...)` (RLS verified)
- [ ] Request inputs and outputs are validated with Zod
- [ ] No raw secrets, API keys, or PII are logged
- [ ] Unit / integration tests added or updated
- [ ] `npm run lint`, `npm run typecheck`, `npm run build`, and `npm test` pass
- [ ] `npm run eval` passes baseline thresholds (if retrieval, chunking, or prompting changed)
