// Unified FastAPI client for Qyzyl AI with automatic offline fallback.
const API_BASE = `${window.location.protocol}//${window.location.hostname || 'localhost'}:8000`;

async function postJson(path, body, timeoutMs = 1500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBackendHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchMarsSites() {
  try {
    const res = await fetch(`${API_BASE}/api/sites`);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function simulateBaseRemote(payload) {
  try {
    return await postJson('/api/simulate-base', payload);
  } catch {
    return null; // Caller falls back to local computation cleanly
  }
}

export async function optimizeBaseRemote(payload) {
  try {
    return await postJson('/api/optimize', payload, 3500);
  } catch {
    return null;
  }
}

export async function tutorChatRemote(payload) {
  try {
    return await postJson('/api/tutor/chat', payload, 20000);
  } catch {
    return null;
  }
}
