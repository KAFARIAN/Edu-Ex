const X = `${import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'}/api/exchange`;

export const PRICES = [
  ['Low', 'Under ₦2,000'],
  ['Medium', '₦2,000–5,000'],
  ['High', 'Above ₦5,000'],
] as const;

export async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(X + path, body === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail;
    throw new Error(typeof detail === 'string' ? detail : 'Please check the form and try again.');
  }
  return res.json();
}
