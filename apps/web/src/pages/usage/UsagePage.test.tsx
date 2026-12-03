/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { UsagePage } from './UsagePage';
import { api } from '../../api/client';
import * as AuthContextModule from '../../context/AuthContext';

jest.mock('../../api/client', () => ({
  api: {
    usage: {
      get: jest.fn(),
    },
  },
}));

describe('UsagePage', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    jest.clearAllMocks();
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'usr-1', email: 'owner@dewey.io', name: 'Owner' },
      org: { id: 'org-1', name: 'Dewey Org', slug: 'dewey-org', plan: 'pro', role: 'owner' },
      token: 'jwt-token',
      role: 'owner',
      isAuthenticated: true,
      canUpload: true,
      canManageKeys: true,
      login: jest.fn(),
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });
  });

  const renderPage = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <UsagePage />
      </QueryClientProvider>,
    );

  it('renders summary cost, token, cache hit rate, and daily metrics', async () => {
    (api.usage.get as jest.Mock).mockResolvedValue({
      summary: {
        totalTokens: 12500,
        promptTokens: 8000,
        completionTokens: 4500,
        estimatedCostUsd: 0.1425,
        cacheHitRate: 0.35,
        totalRequests: 42,
      },
      daily: [
        {
          date: '2026-12-01',
          promptTokens: 8000,
          completionTokens: 4500,
          totalTokens: 12500,
          estimatedCostUsd: 0.1425,
          requestCount: 42,
        },
      ],
    });

    renderPage();

    expect(await screen.findAllByText('$0.1425')).toHaveLength(2);
    expect(screen.getByText('35.0%')).toBeInTheDocument();
    expect(screen.getByText('2026-12-01')).toBeInTheDocument();
  });

  it('renders an error alert when usage API fails', async () => {
    (api.usage.get as jest.Mock).mockRejectedValue(new Error('Usage service unavailable'));

    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Usage service unavailable');
  });
});
