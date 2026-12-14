import type {
  LoginPayload,
  LogoutResponse,
  RegisterPayload,
  RegisterResponse,
  TokenResponse,
  User,
} from '../types/auth';
import { apiRequest } from './api';

export const authService = {
  register(payload: RegisterPayload): Promise<RegisterResponse> {
    return apiRequest<RegisterResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: LoginPayload): Promise<TokenResponse> {
    return apiRequest<TokenResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getCurrentUser(): Promise<User> {
    return apiRequest<User>('/api/auth/me', {
      method: 'GET',
      auth: true,
    });
  },

  logout(): Promise<LogoutResponse> {
    return apiRequest<LogoutResponse>('/api/auth/logout', {
      method: 'POST',
      auth: true,
    });
  },
};

