/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { RegisterPage } from './RegisterPage';
import { api } from '../../api/client';
import * as AuthContextModule from '../../context/AuthContext';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
    <a href={to}>{children}</a>
  ),
}));

jest.mock('../../api/client', () => ({
  api: {
    auth: {
      register: jest.fn(),
    },
  },
}));

describe('RegisterPage', () => {
  const mockLogin = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      user: null,
      org: null,
      token: null,
      role: 'viewer',
      isAuthenticated: false,
      canUpload: false,
      canManageKeys: false,
      login: mockLogin,
      logout: jest.fn(),
      switchOrg: jest.fn(),
    });
  });

  it('auto-generates orgSlug, registers user + org, and navigates to /chat', async () => {
    const authPayload = {
      accessToken: 'jwt-new',
      refreshToken: 'refresh-new',
      user: { id: 'usr-1', email: 'bob@acme.io', name: 'Bob' },
      org: { id: 'org-1', name: 'Acme Labs', slug: 'acme-labs', plan: 'starter', role: 'owner' as const },
    };
    (api.auth.register as jest.Mock).mockResolvedValue(authPayload);

    render(<RegisterPage />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Bob' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'bob@acme.io' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'SecurePass123!' } });
    fireEvent.change(screen.getByLabelText(/Org Name/i), {
      target: { value: 'Acme Labs' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Register Organization/i }));

    await waitFor(() => {
      expect(api.auth.register).toHaveBeenCalledWith({
        name: 'Bob',
        email: 'bob@acme.io',
        password: 'SecurePass123!',
        orgName: 'Acme Labs',
        orgSlug: 'acme-labs',
      });
      expect(mockLogin).toHaveBeenCalledWith(authPayload);
      expect(mockNavigate).toHaveBeenCalledWith('/chat');
    });
  });

  it('displays error banner when registration fails', async () => {
    (api.auth.register as jest.Mock).mockRejectedValue(new Error('Email already in use'));

    render(<RegisterPage />);

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Bob' } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), { target: { value: 'bob@acme.io' } });
    fireEvent.change(screen.getByLabelText(/Password/i), { target: { value: 'SecurePass123!' } });
    fireEvent.change(screen.getByLabelText(/Org Name/i), { target: { value: 'Acme' } });
    fireEvent.click(screen.getByRole('button', { name: /Register Organization/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Email already in use');
  });
});
