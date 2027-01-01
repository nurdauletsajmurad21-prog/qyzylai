export interface BackendHealth {
  status: string;
  mode?: string;
  version?: string;
  optimizer?: string;
  ml_ready?: boolean;
  tutor_live?: boolean;
}

export interface MlFeatureImportance {
  feature: string;
  importance: number;
  importance_pct: number;
}

export interface MlTargetMetric {
  r2: number;
  mae: number;
  rmse: number;
}

export interface MlStatusResponse {
  ready: boolean;
  model_name: string;
  targets?: string[];
  r2: number | null;
  r2_score?: number | null;
  mae: number | null;
  rmse?: number | null;
  cv_mae: number | null;
  cv_mae_std?: number | null;
  samples: number;
  train_samples?: number;
  test_samples?: number;
  train_time_ms?: number;
  trained_at?: string;
  per_target?: Record<string, MlTargetMetric>;
  feature_importance: MlFeatureImportance[];
}

export interface MlOptimizeMeta {
  model_name: string;
  r2: number;
  mae: number;
  rmse?: number;
  cv_mae?: number;
  samples: number;
  train_time_ms?: number;
  screened_candidates: number;
  inference_ms: number;
  feature_importance: MlFeatureImportance[];
}

export interface TutorChatPayload {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  language: 'ru' | 'kk' | 'en';
  context: Record<string, unknown>;
}

export interface TutorAction {
  label: string;
  tab?: 'dashboard' | 'academy' | 'atlas' | 'ares' | 'argus' | 'optimization';
  target?: string;
  mission?: 'outpost' | 'flare' | 'ice' | 'night' | 'budget';
  mode?: 'student' | 'teacher';
  autoNavigate?: boolean;
}

export interface TutorChatResponse {
  reply: string;
  actions?: TutorAction[];
  mode: 'live' | 'offline';
  model?: string;
  error_status?: number | null;
  error_detail?: string | null;
}

const API_BASE =
  (typeof window !== 'undefined' && (window as unknown as { QYZYL_API_BASE?: string }).QYZYL_API_BASE) ||
  'http://127.0.0.1:8000';

async function fetchJson<T>(path: string, init: RequestInit = {}, timeoutMs = 4500): Promise<T | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface OptimizePayload {
  crew: number;
  objective: 'mass' | 'safety' | 'balanced';
  scenario: string;
  second_scenario?: string;
  intensity: number;
  second_intensity?: number | null;
  duration_h: number;
  generations: number;
  population: number;
  site_id: string;
}

export interface OptimizePoint {
  massTonnes: number;
  survivalScore: number;
  netKW?: number;
  radiationDoseMilliSv?: number;
  modules: Record<string, number>;
}

export interface OptimizeHistoryStep {
  generation: number;
  bestFitness: number;
  survivalScore: number;
  massTonnes: number;
}

export interface OptimizeRemoteResponse {
  algorithm?: string;
  engine?: string;
  generations: number;
  population: number;
  objective: 'mass' | 'safety' | 'balanced';
  best_modules: Record<string, number>;
  evaluation: {
    massTonnes: number;
    generationKW: number;
    loadKW: number;
    netKW: number;
    totalBattKWh: number;
    hoursToPowerLoss: number | null;
    radiationDoseMilliSv: number;
    survivalScore: number;
    capacities?: { living: number; sanitation: number; shelter: number };
  };
  history: OptimizeHistoryStep[];
  pareto: OptimizePoint[];
  candidates: OptimizePoint[];
  ml_meta?: MlOptimizeMeta;
}

export async function checkBackendHealth(): Promise<BackendHealth | null> {
  return fetchJson<BackendHealth>('/api/health', { method: 'GET' }, 1800);
}

export async function fetchMlStatus(): Promise<MlStatusResponse | null> {
  return fetchJson<MlStatusResponse>('/api/ml/status', { method: 'GET' }, 25000);
}

export async function optimizeBaseRemote(payload: OptimizePayload): Promise<OptimizeRemoteResponse | null> {
  return fetchJson<OptimizeRemoteResponse>(
    '/api/optimize',
    { method: 'POST', body: JSON.stringify(payload) },
    25000
  );
}

export async function tutorChatRemote(payload: TutorChatPayload): Promise<TutorChatResponse | null> {
  return fetchJson<TutorChatResponse>(
    '/api/tutor/chat',
    { method: 'POST', body: JSON.stringify(payload) },
    22000
  );
}
