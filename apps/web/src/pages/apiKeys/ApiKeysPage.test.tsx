/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ApiKeysPage } from './ApiKeysPage';
import { api } from '../../api/client';
import * as AuthContextModule from '../../context/AuthContext';

jest.mock('../../api/client', () => ({
  api: {
    apiKeys: {
      list: jest.fn(),
      create: jest.fn(),
      revoke: jest.fn(),
    },
  },
}));

describe('ApiKeysPage RBAC & State Handling', () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    jest.clearAllMocks();
  });

  const renderWithProviders = () => {
    return render(
      <QueryClientProvider client={queryClient}>
        <ApiKeysPage />
      </QueryClientProvider>,
    );
  };

  it('ACCEPTANCE CRITERIA: A viewer role CANNOT see key management actions', async () => {
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'usr-1', email: 'viewer@dewey.io', name: 'Viewer User' },
      org: { id: 'org-1', name: 'Dewey Org', slug: 'dewey-org', plan: 'pro', role: 'viewer' },
      token: 'jwt-viewer-token',
      role: 'viewer',
      isAuthenticated: true,
      canUpload: false,
      canManageKeys: false, // Viewer role
      login: jest.fn(),
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });

    (api.apiKeys.list as jest.Mock).mockResolvedValue({
      apiKeys: [
        {
          id: 'key-1',
          name: 'Public Widget Key',
          prefix: 'abc12345',
          scopes: ['chat:read'],
          createdAt: new Date().toISOString(),
          expiresAt: null,
          lastUsedAt: null,
          revokedAt: null,
        },
      ],
    });

    renderWithProviders();

    expect(await screen.findByText('Public Widget Key')).toBeInTheDocument();

    // Verify Create API Key button is NOT rendered for Viewer role
    expect(screen.queryByTestId('create-api-key-btn')).not.toBeInTheDocument();
    expect(screen.queryByText('Create API Key')).not.toBeInTheDocument();

    // Verify Revoke button is NOT rendered for Viewer role
    expect(screen.queryByTestId('revoke-key-key-1')).not.toBeInTheDocument();
    expect(screen.queryByText('Revoke')).not.toBeInTheDocument();

    // Verify Viewer alert is shown
    expect(
      screen.getByText((_content, element) => {
        return (
          element?.tagName.toLowerCase() === 'span' &&
          (element.textContent?.includes('Viewer access in this organization') ?? false)
        );
      }),
    ).toBeInTheDocument();
  });

  it('An owner role CAN see create API key and revoke buttons', async () => {
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'usr-owner', email: 'owner@dewey.io', name: 'Owner User' },
      org: { id: 'org-1', name: 'Dewey Org', slug: 'dewey-org', plan: 'enterprise', role: 'owner' },
      token: 'jwt-owner-token',
      role: 'owner',
      isAuthenticated: true,
      canUpload: true,
      canManageKeys: true, // Owner role
      login: jest.fn(),
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });

    (api.apiKeys.list as jest.Mock).mockResolvedValue({
      apiKeys: [
        {
          id: 'key-2',
          name: 'Backend Production Ingestion Key',
          prefix: 'prod9999',
          scopes: ['chat:read', 'docs:write'],
          createdAt: new Date().toISOString(),
          expiresAt: null,
          lastUsedAt: null,
          revokedAt: null,
        },
      ],
    });

    renderWithProviders();

    expect(await screen.findByText('Backend Production Ingestion Key')).toBeInTheDocument();

    // Owner can see Create API Key button and Revoke button
    expect(screen.getByTestId('create-api-key-btn')).toBeInTheDocument();
    expect(screen.getByTestId('revoke-key-key-2')).toBeInTheDocument();
  });
});
