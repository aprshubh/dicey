import { request } from './client.js';
import type { IUser } from '../types.js';

interface AuthResponse {
  success: boolean;
  message?: string;
  data: {
    user: IUser;
  };
}

export const authApi = {
  async register(name: string, email: string, password: string) {
    const res = await request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    return res.data;
  },

  async login(email: string, password: string) {
    const res = await request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.data;
  },

  async getProfile(): Promise<IUser> {
    const res = await request<{ success: boolean; data: { user: IUser } }>('/auth/me');
    return res.data.user;
  },

  async logout(): Promise<void> {
    await request('/auth/logout', { method: 'POST' });
  },

  async verifyEmail(token: string, email?: string) {
    return request<{ success: boolean; message: string }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(email ? { token, email } : { token }),
    });
  },

  async resendVerification(email: string) {
    return request<{ success: boolean; message: string }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async forgotPassword(email: string) {
    return request<{ success: boolean; message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, newPassword: string, email?: string) {
    return request<{ success: boolean; message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(email ? { token, newPassword, email } : { token, newPassword }),
    });
  },

  async updateProfile(name: string) {
    const res = await request<{ success: boolean; data: { user: IUser } }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
    return res.data.user;
  },

  async changePassword(currentPassword: string, newPassword: string) {
    return request<{ success: boolean; message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },
};
