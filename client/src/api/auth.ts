import { request } from './client.ts';
import type { IUser } from '../types.ts';

export interface RegisterResponseData {
  user: IUser;
  emailSent?: boolean;
  verificationToken?: string;
}

export interface LoginResponseData {
  user: IUser;
}

export interface ResendVerificationResponse {
  success: boolean;
  message: string;
  data?: {
    verificationToken?: string;
  };
}

export interface ForgotPasswordResponse {
  success: boolean;
  message: string;
  data?: {
    resetToken?: string;
  };
}

export const authApi = {
  async register(name: string, email: string, password: string): Promise<RegisterResponseData> {
    const res = await request<{ success: boolean; message?: string; data: RegisterResponseData }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    return res.data;
  },

  async login(email: string, password: string): Promise<LoginResponseData> {
    const res = await request<{ success: boolean; message?: string; data: LoginResponseData }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    return res.data;
  },

  async getSession(): Promise<IUser | null> {
    const res = await request<{ success: boolean; data: { authenticated: boolean; user: IUser | null } }>('/auth/session');
    return res.data.user ?? null;
  },

  async getProfile(): Promise<IUser> {
    const res = await request<{ success: boolean; data: { user: IUser } }>('/auth/me');
    return res.data.user;
  },

  async logout(): Promise<void> {
    await request('/auth/logout', { method: 'POST' });
  },

  async verifyEmail(token: string, email: string) {
    return request<{ success: boolean; message: string }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token, email }),
    });
  },

  async resendVerification(email: string): Promise<ResendVerificationResponse> {
    return request<ResendVerificationResponse>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async forgotPassword(email: string): Promise<ForgotPasswordResponse> {
    return request<ForgotPasswordResponse>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, newPassword: string, email: string) {
    return request<{ success: boolean; message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword, email }),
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
