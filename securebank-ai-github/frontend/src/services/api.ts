const API_BASE = '/api';

let customerTokenMemory: string | null = sessionStorage.getItem('sb_customer_token');
let adminTokenMemory: string | null = sessionStorage.getItem('sb_admin_token');

export function setCustomerToken(token: string | null) {
  customerTokenMemory = token;
  if (token) sessionStorage.setItem('sb_customer_token', token);
  else sessionStorage.removeItem('sb_customer_token');
}

export function setAdminToken(token: string | null) {
  adminTokenMemory = token;
  if (token) sessionStorage.setItem('sb_admin_token', token);
  else sessionStorage.removeItem('sb_admin_token');
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { authScope?: 'customer' | 'admin' | 'none' } = {}
): Promise<T> {
  const { authScope = 'customer', headers, ...rest } = options;
  const reqHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((headers as Record<string, string>) || {}),
  };

  if (authScope === 'customer' && customerTokenMemory) {
    reqHeaders['Authorization'] = `Bearer ${customerTokenMemory}`;
  } else if (authScope === 'admin' && adminTokenMemory) {
    reqHeaders['Authorization'] = `Bearer ${adminTokenMemory}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    headers: reqHeaders,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/csv')) {
    if (!res.ok) throw new Error('Failed to export CSV.');
    return (await res.text()) as unknown as T;
  }

  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && authScope !== 'none') {
      if (authScope === 'customer') {
        setCustomerToken(null);
        window.dispatchEvent(new CustomEvent('sb:customer-unauthorized'));
      } else if (authScope === 'admin') {
        setAdminToken(null);
        window.dispatchEvent(new CustomEvent('sb:admin-unauthorized'));
      }
    }
    const err = new Error(data.message || `Request failed (${res.status})`) as Error & {
      status?: number;
      data?: unknown;
    };
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data as T;
}

export function getAuthHeaders(scope: 'customer' | 'admin'): Record<string, string> {
  const token = scope === 'admin' ? adminTokenMemory : customerTokenMemory;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
