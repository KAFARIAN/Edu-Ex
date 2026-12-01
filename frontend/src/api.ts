import { supabase } from './supabase';

const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

export const PRICES = [
  ['Low', 'Low-cost'],
  ['Medium', 'Standard'],
  ['High', 'Premium'],
] as const;

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

/** Calls the server, sending the login token when there is one. A body makes it a POST. */
export async function request<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => { throw new ApiError('Could not reach the server. Wait a moment and try again.', 0); });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail;
    throw new ApiError(typeof detail === 'string' ? detail : 'Please check the form and try again.', res.status);
  }
  return res.json();
}

export const call = <T,>(path: string, body?: unknown) => request<T>(`/api/exchange${path}`, body);
