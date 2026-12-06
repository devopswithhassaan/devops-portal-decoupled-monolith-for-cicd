// Talking to the backend. nginx forwards every /api/... request to the backend
// container, so the browser only ever talks to one address (no CORS).
const tokenKey = "devops-learning-portal-token";

export function readToken() {
  try {
    return localStorage.getItem(tokenKey);
  } catch {
    return null;
  }
}

export function writeToken(token) {
  try {
    if (token) localStorage.setItem(tokenKey, token);
    else localStorage.removeItem(tokenKey);
  } catch {}
}

// fetch() with a timeout, the sign-in token, and the JSON body already read.
export async function fetchJson(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const token = readToken();
    const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) };
    const response = await fetch(url, { ...options, headers, signal: controller.signal });
    const body = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, body };
  } finally {
    clearTimeout(timer);
  }
}

export function sendJson(url, method, data) {
  return fetchJson(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
}

export const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });
export const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
