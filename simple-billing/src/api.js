const KEY = 'agribill_simple_token';

export const isLoggedIn = () => Boolean(localStorage.getItem(KEY));

export function logout() {
  localStorage.removeItem(KEY);
  window.location.assign('/');
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem(KEY) ?? ''}` },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('No connection. Check the internet and try again.');
  }
  if (res.status === 401 && path !== '/login') logout();
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.message ?? 'The server did not answer. Try again.');
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  put: (path, body) => request('PUT', path, body),
  remove: (path) => request('DELETE', path),
};

export async function login(password) {
  localStorage.setItem(KEY, (await api.post('/login', { password })).token);
}

// crypto.randomUUID only exists on https pages, and a shop may open this over local wifi.
export const newRequestId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
