import { useMutation } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import type { AuthSessionResponse } from '../../api/types';

export interface LoginPayload {
  email: string;
  password: string;
}

export function useLoginMutation() {
  return useMutation({
    mutationFn: (payload: LoginPayload) =>
      apiFetch<AuthSessionResponse>('/api/v1/auth/login', {
        method: 'POST',
        body: payload,
      }),
  });
}

export interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
  role: 'customer' | 'provider';
  timezone: string;
  isAdultConfirmed: true;
  tosVersion: string;
  privacyVersion: string;
}

export function useRegisterMutation() {
  return useMutation({
    mutationFn: (payload: RegisterPayload) =>
      apiFetch<AuthSessionResponse>('/api/v1/auth/register', {
        method: 'POST',
        body: payload,
      }),
  });
}

export function useVerifyEmailMutation() {
  return useMutation({
    mutationFn: (token: string) =>
      apiFetch<{ verified: true }>('/api/v1/auth/verify-email', {
        method: 'POST',
        body: { token },
      }),
  });
}

export function useForgotPasswordMutation() {
  return useMutation({
    mutationFn: (email: string) =>
      apiFetch<{ ok: true }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: { email },
      }),
  });
}

export function useResetPasswordMutation() {
  return useMutation({
    mutationFn: (payload: { token: string; password: string }) =>
      apiFetch<{ ok: true }>('/api/v1/auth/reset-password', {
        method: 'POST',
        body: payload,
      }),
  });
}
