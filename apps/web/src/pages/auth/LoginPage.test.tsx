/**
 * @jest-environment jsdom
 */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { LoginPage, DEMO_CREDENTIALS } from './LoginPage';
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
      login: jest.fn(),
      register: jest.fn(),
    },
  },
}));

describe('LoginPage', () => {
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

  it('submits credentials, stores auth session, and navigates to /chat', async () => {
    const authPayload = {
      accessToken: 'jwt-token',
      refreshToken: 'refresh-token',
      user: { id: 'usr-1', email: 'alice@dewey.io', name: 'Alice' },
      org: { id: 'org-1', name: 'Acme', slug: 'acme', plan: 'pro', role: 'owner' as const },
    };
    (api.auth.login as jest.Mock).mockResolvedValue(authPayload);

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'alice@dewey.io' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'StrongPass123!' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));

    await waitFor(() => {
      expect(api.auth.login).toHaveBeenCalledWith({
        email: 'alice@dewey.io',
        password: 'StrongPass123!',
      });
      expect(mockLogin).toHaveBeenCalledWith(authPayload);
      expect(mockNavigate).toHaveBeenCalledWith('/chat');
    });
  });

  it('displays an error alert when authentication fails', async () => {
    (api.auth.login as jest.Mock).mockRejectedValue(new Error('Invalid credentials'));

    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: 'bad@dewey.io' },
    });
    fireEvent.change(screen.getByLabelText(/Password/i), {
      target: { value: 'wrongpass' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Sign In$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid credentials');
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('fills demo credentials when clicking Fill Demo Credentials', () => {
    render(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: /Fill Demo Credentials/i }));

    expect(screen.getByLabelText(/Email address/i)).toHaveValue(DEMO_CREDENTIALS.email);
    expect(screen.getByLabelText(/Password/i)).toHaveValue(DEMO_CREDENTIALS.password);
  });

  it('auto-provisions demo account on first One-Click Demo Sign In and navigates to /chat', async () => {
    const demoAuthPayload = {
      accessToken: 'jwt-demo',
      refreshToken: 'refresh-demo',
      user: { id: 'usr-demo', email: DEMO_CREDENTIALS.email, name: DEMO_CREDENTIALS.name },
      org: { id: 'org-demo', name: DEMO_CREDENTIALS.orgName, slug: DEMO_CREDENTIALS.orgSlug, plan: 'free', role: 'owner' as const },
    };
    (api.auth.login as jest.Mock).mockRejectedValueOnce(new Error('Invalid email or password'));
    (api.auth.register as jest.Mock).mockResolvedValueOnce(demoAuthPayload);

    render(<LoginPage />);

    fireEvent.click(screen.getByRole('button', { name: /One-Click Demo Sign In/i }));

    await waitFor(() => {
      expect(api.auth.register).toHaveBeenCalledWith({
        name: DEMO_CREDENTIALS.name,
        email: DEMO_CREDENTIALS.email,
        password: DEMO_CREDENTIALS.password,
        orgName: DEMO_CREDENTIALS.orgName,
        orgSlug: DEMO_CREDENTIALS.orgSlug,
      });
      expect(mockLogin).toHaveBeenCalledWith(demoAuthPayload);
      expect(mockNavigate).toHaveBeenCalledWith('/chat');
    });
  });
});
