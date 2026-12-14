import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthProvider } from '../contexts/AuthContext';
import { ThemeProvider } from '../contexts/ThemeContext';
import { clearAccessToken, getAccessToken, setAccessToken } from '../services/api';

function renderApp(initialEntries: string[] = ['/login']) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Phase 1 Authentication UI', () => {
  it('validates login form fields before calling API', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    renderApp(['/login']);
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('toggles password visibility on login and register', async () => {
    const user = userEvent.setup();
    renderApp(['/login']);

    const passwordInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput.type).toBe('text');

    await user.click(screen.getByRole('button', { name: /hide password/i }));
    expect(passwordInput.type).toBe('password');
  });

  it('displays API error message when login fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ detail: 'Invalid email or password.' }, 401),
    );

    renderApp(['/login']);
    await user.type(screen.getByLabelText(/email address/i), 'alex@company.com');
    await user.type(screen.getByLabelText(/^password$/i), 'WrongPass1!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Invalid email or password.')).toBeInTheDocument();
  });

  it('shows loading state while submitting login and navigates to workspace on success', async () => {
    const user = userEvent.setup();
    let resolveLogin!: (res: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolveLogin = resolve;
    });

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.includes('/api/auth/login')) return pendingPromise;
      if (url.includes('/api/documents')) return Promise.resolve(jsonResponse({ documents: [] }));
      if (url.includes('/api/conversations/models')) {
        return Promise.resolve(
          jsonResponse([
            { id: 'nova-micro', label: 'Amazon Nova Micro', description: 'Fast' },
            { id: 'nova-lite', label: 'Amazon Nova Lite', description: 'Balanced' },
            { id: 'nova-pro', label: 'Amazon Nova Pro', description: 'Pro' },
          ]),
        );
      }
      if (url.includes('/api/conversations')) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse({}));
    });

    renderApp(['/login']);
    await user.type(screen.getByLabelText(/email address/i), 'alex@company.com');
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass1!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(screen.getByRole('button', { name: /signing in/i })).toBeDisabled();

    resolveLogin(
      jsonResponse({
        access_token: 'jwt-token-123',
        token_type: 'bearer',
        expires_in: 1800,
        user: {
          id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Alex Morgan',
          email: 'alex@company.com',
          created_at: '2026-12-11T05:00:00Z',
        },
      }),
    );

    expect(await screen.findByText('Upload a PDF to get started')).toBeInTheDocument();
    expect(screen.getByText('Alex Morgan')).toBeInTheDocument();
    expect(screen.getByText('alex@company.com')).toBeInTheDocument();
    expect(getAccessToken()).toBe('jwt-token-123');
  });

  it('validates registration form fields and password strength', async () => {
    const user = userEvent.setup();
    renderApp(['/register']);

    await user.type(screen.getByLabelText(/full name/i), 'A');
    await user.type(screen.getByLabelText(/work email/i), 'bad-email');
    await user.type(screen.getByLabelText(/^password$/i), 'weak');
    await user.type(screen.getByLabelText(/confirm password/i), 'different');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(screen.getByText('Full name must be at least 2 characters.')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(
      screen.getByText(
        'Password must be 8+ characters with uppercase, lowercase, number, and special character.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument();
  });

  it('registers a new user and redirects to login with success banner', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse(
        {
          message: 'Account created successfully.',
          user: {
            id: '22222222-2222-2222-2222-222222222222',
            full_name: 'Jamie Lee',
            email: 'jamie@company.com',
            created_at: '2026-12-11T05:00:00Z',
          },
        },
        201,
      ),
    );

    renderApp(['/register']);
    await user.type(screen.getByLabelText(/full name/i), 'Jamie Lee');
    await user.type(screen.getByLabelText(/work email/i), 'jamie@company.com');
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass1!');
    await user.type(screen.getByLabelText(/confirm password/i), 'StrongPass1!');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(await screen.findByText('Account created')).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toHaveValue('jamie@company.com');
  });

  it('logs out and redirects to login page', async () => {
    const user = userEvent.setup();
    setAccessToken('valid-token');

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        jsonResponse({
          id: '11111111-1111-1111-1111-111111111111',
          full_name: 'Alex Morgan',
          email: 'alex@company.com',
          created_at: '2026-12-11T05:00:00Z',
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ message: 'Logged out successfully.' }));

    renderApp(['/profile']);
    expect(await screen.findByText('Account Profile')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sign out/i }));

    await waitFor(() => {
      expect(screen.getByText('Welcome back')).toBeInTheDocument();
    });
    expect(getAccessToken()).toBeNull();
  });

  it('clears auth state and shows session expired message when /api/auth/me returns 401', async () => {
    clearAccessToken();
    setAccessToken('expired-token');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({ detail: 'Session expired. Please log in again.' }, 401),
    );

    renderApp(['/profile']);

    expect(
      await screen.findByText('Your session has expired. Please log in again.'),
    ).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
  });
});
