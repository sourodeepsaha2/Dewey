import { Pool, PoolClient } from 'pg';
import { withTenant, getCurrentTenant } from './withTenant';
import { AppError } from '../errors/AppError';

describe('withTenant Transactional Isolation', () => {
  interface MockPgState {
    inTransaction: boolean;
    sessionConfig: Record<string, string>;
    transactionConfig: Record<string, string>;
    queries: string[];
    released: boolean;
  }

  function createMockPool() {
    const state: MockPgState = {
      inTransaction: false,
      sessionConfig: {},
      transactionConfig: {},
      queries: [],
      released: false,
    };

    const mockClient = {
      query: jest.fn(async (text: string, params?: unknown[]) => {
        state.queries.push(text);

        if (text === 'BEGIN') {
          state.inTransaction = true;
          state.transactionConfig = { ...state.sessionConfig };
          return { rows: [], rowCount: 0 };
        }

        if (text === 'COMMIT' || text === 'ROLLBACK') {
          state.inTransaction = false;
          // PostgreSQL transaction-local settings reset on COMMIT/ROLLBACK
          state.transactionConfig = {};
          return { rows: [], rowCount: 0 };
        }

        if (text.includes('set_config')) {
          const settingValue = (params?.[0] ?? params?.[1]) as string;
          state.transactionConfig['app.current_org'] = settingValue;
          return { rows: [{ set_config: settingValue }], rowCount: 1 };
        }

        if (text.includes('current_setting')) {
          const val = state.inTransaction
            ? (state.transactionConfig['app.current_org'] ?? null)
            : (state.sessionConfig['app.current_org'] ?? null);
          return { rows: [{ org: val }], rowCount: 1 };
        }

        return { rows: [], rowCount: 0 };
      }),
      release: jest.fn(() => {
        state.released = true;
      }),
    } as unknown as PoolClient;

    const mockPool = {
      connect: jest.fn(async () => mockClient),
    } as unknown as Pool;

    return { mockPool, mockClient, state };
  }

  it('proves withTenant sets app.current_org and that it resets after the transaction', async () => {
    const { mockPool, mockClient, state } = createMockPool();
    const testOrgId = 'a4b5c6d7-1234-5678-9abc-def012345678';

    // 1. Before transaction starts: app.current_org is unset / null
    const beforeOrg = await getCurrentTenant(mockClient);
    expect(beforeOrg).toBeNull();

    // 2. Execute within withTenant
    let observedOrgInsideTx: string | null = null;
    const result = await withTenant(
      testOrgId,
      async client => {
        observedOrgInsideTx = await getCurrentTenant(client);
        return { success: true };
      },
      mockPool,
    );

    // 3. Inside transaction: app.current_org must match testOrgId
    expect(result).toEqual({ success: true });
    expect(observedOrgInsideTx).toBe(testOrgId);

    // 4. After transaction commits: app.current_org resets to null
    const afterOrg = await getCurrentTenant(mockClient);
    expect(afterOrg).toBeNull();

    // 5. Verify transaction lifecycle queries and client release
    expect(state.queries).toContain('BEGIN');
    expect(state.queries).toContain("SELECT set_config('app.current_org', $1, true)");
    expect(state.queries).toContain('COMMIT');
    expect(state.released).toBe(true);
  });

  it('proves app.current_org resets even when an error occurs and transaction rolls back', async () => {
    const { mockPool, mockClient, state } = createMockPool();
    const testOrgId = 'b8c9d0e1-4321-8765-cba9-0123456789ab';

    await expect(
      withTenant(
        testOrgId,
        async client => {
          const org = await getCurrentTenant(client);
          expect(org).toBe(testOrgId);
          throw new Error('Database write constraint violation');
        },
        mockPool,
      ),
    ).rejects.toThrow('Database write constraint violation');

    // After rollback: app.current_org must be reset to null
    const afterRollbackOrg = await getCurrentTenant(mockClient);
    expect(afterRollbackOrg).toBeNull();

    // Verify ROLLBACK was called and client released
    expect(state.queries).toContain('BEGIN');
    expect(state.queries).toContain('ROLLBACK');
    expect(state.released).toBe(true);
  });

  it('rejects with AppError.tenantRequired if orgId is missing or empty', async () => {
    const { mockPool, state } = createMockPool();

    await expect(withTenant('', async () => 'ok', mockPool)).rejects.toThrow(AppError);
    await expect(withTenant('   ', async () => 'ok', mockPool)).rejects.toThrow(
      'Valid tenant organization ID is required',
    );

    expect(state.queries).toHaveLength(0);
    expect(mockPool.connect).not.toHaveBeenCalled();
  });
});
