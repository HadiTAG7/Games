export async function apiRequest<T = any>(
  serverUrl: string,
  path: string,
  body?: Record<string, any>,
): Promise<T> {
  const res = await fetch(`${serverUrl.replace(/\/+$/, '')}${path}`, {
    method: body ? 'POST' : 'GET',
    credentials: 'include',
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || 'صار خطأ في الاتصال بالسيرفر');
  }
  return data as T;
}

export async function fetchRoomGroupNames(serverUrl: string, code: string): Promise<string[]> {
  try {
    const out = await apiRequest<{ names?: string[] }>(serverUrl, `/api/rooms/${encodeURIComponent(code)}/names`);
    return Array.isArray(out.names) ? out.names : [];
  } catch {
    return [];
  }
}
