/**
 * @jest-environment jsdom
 */
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DocumentsPage } from './DocumentsPage';
import { api } from '../../api/client';
import * as AuthContextModule from '../../context/AuthContext';

jest.mock('../../api/client', () => ({
  api: {
    documents: {
      list: jest.fn(),
      delete: jest.fn(),
      upload: jest.fn(),
    },
  },
}));

describe('DocumentsPage RBAC & State Handling', () => {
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
        <DocumentsPage />
      </QueryClientProvider>,
    );
  };

  it('ACCEPTANCE CRITERIA: A viewer role CANNOT see upload or delete actions', async () => {
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'usr-1', email: 'viewer@dewey.io', name: 'Viewer User' },
      org: { id: 'org-1', name: 'Dewey Org', slug: 'dewey-org', plan: 'pro', role: 'viewer' },
      token: 'jwt-viewer-token',
      role: 'viewer',
      isAuthenticated: true,
      canUpload: false, // Viewer role
      canManageKeys: false,
      login: jest.fn(),
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });

    (api.documents.list as jest.Mock).mockResolvedValue({
      documents: [
        {
          id: 'doc-1',
          title: 'Dewey Architecture Overview',
          mimeType: 'text/plain',
          status: 'ready',
          contentHash: 'hash123',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    renderWithProviders();

    // Verify document title is visible
    expect(await screen.findByText('Dewey Architecture Overview')).toBeInTheDocument();

    // Verify upload button is NOT rendered for Viewer role
    expect(screen.queryByTestId('upload-document-btn')).not.toBeInTheDocument();
    expect(screen.queryByText('Upload Document')).not.toBeInTheDocument();

    // Verify delete button is NOT rendered for Viewer role
    expect(screen.queryByTestId('delete-doc-doc-1')).not.toBeInTheDocument();
  });

  it('An admin role CAN see upload and delete actions', async () => {
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'usr-2', email: 'admin@dewey.io', name: 'Admin User' },
      org: { id: 'org-1', name: 'Dewey Org', slug: 'dewey-org', plan: 'pro', role: 'admin' },
      token: 'jwt-admin-token',
      role: 'admin',
      isAuthenticated: true,
      canUpload: true, // Admin role
      canManageKeys: true,
      login: jest.fn(),
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });

    (api.documents.list as jest.Mock).mockResolvedValue({
      documents: [
        {
          id: 'doc-2',
          title: 'PostgreSQL Multi-Tenancy Guide',
          mimeType: 'text/plain',
          status: 'ready',
          contentHash: 'hash456',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });

    renderWithProviders();

    expect(await screen.findByText('PostgreSQL Multi-Tenancy Guide')).toBeInTheDocument();
    // Admin can see upload button and delete button
    expect(screen.getByTestId('upload-document-btn')).toBeInTheDocument();
    expect(screen.getByTestId('delete-doc-doc-2')).toBeInTheDocument();
  });

  it('renders clean empty state when no documents exist', async () => {
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'usr-1', email: 'viewer@dewey.io', name: 'Viewer User' },
      org: { id: 'org-1', name: 'Dewey Org', slug: 'dewey-org', plan: 'pro', role: 'viewer' },
      token: 'jwt-viewer-token',
      role: 'viewer',
      isAuthenticated: true,
      canUpload: false,
      canManageKeys: false,
      login: jest.fn(),
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });

    (api.documents.list as jest.Mock).mockResolvedValue({
      documents: [],
    });

    renderWithProviders();

    expect(await screen.findByText('No documents uploaded yet')).toBeInTheDocument();
  });
});
