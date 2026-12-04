/**
 * @jest-environment jsdom
 */
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ChatPlaygroundPage } from './ChatPlaygroundPage';
import { api } from '../../api/client';
import * as AuthContextModule from '../../context/AuthContext';

jest.mock('../../api/client', () => ({
  api: {
    chat: {
      stream: jest.fn(),
    },
  },
}));

describe('ChatPlaygroundPage', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: { id: 'usr-1', email: 'member@dewey.io', name: 'Member' },
      org: { id: 'org-1', name: 'Dewey Org', slug: 'dewey-org', plan: 'pro', role: 'member' },
      token: 'jwt-token',
      role: 'member',
      isAuthenticated: true,
      canUpload: true,
      canManageKeys: false,
      login: jest.fn(),
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });
  });

  it('streams assistant tokens and renders clickable citation pills', async () => {
    (api.chat.stream as jest.Mock).mockImplementation(
      async (
        _query: string,
        opts: {
          onToken: (token: string) => void;
          onCitation: (citations: Array<{ index: number; documentTitle: string; page: number; chunkId: string; excerpt?: string }>) => void;
          onDone: () => void;
        },
      ) => {
        opts.onToken('Dewey uses PostgreSQL RLS [1].');
        opts.onCitation([
          {
            index: 1,
            documentTitle: 'Security Architecture',
            page: 3,
            chunkId: 'chunk-abc',
            excerpt: 'Row-Level Security enforces strict tenant isolation.',
          },
        ]);
        opts.onDone();
      },
    );

    render(<ChatPlaygroundPage />);

    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: 'How does tenant isolation work?' } });
    fireEvent.submit(input.closest('form')!);

    expect(await screen.findByText(/Dewey uses PostgreSQL RLS/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Security Architecture/i)).toBeInTheDocument();
    });
  });
});
