/**
 * Hafif global durum deposu (ek bağımlılık yok). Seçici ile abone olan
 * bileşenler yalnızca ilgilendikleri alan değişince yeniden çizilir.
 */
import { useSyncExternalStore, useRef } from 'react';
import type { ModelPlan } from '../core/deviceProfile';
import type { LlmTier } from '../core/models';
import type { LiveStats } from '../../modules/jarvis-system';

export type Phase = 'boot' | 'setup' | 'loading' | 'ready' | 'error';
export type Activity = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking';

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  pending?: boolean;
  /** Yanıtın kaynağı: kural motoru veya LLM */
  via?: 'komut' | 'llm';
  ms?: number;
}

export interface DownloadState {
  key: string;
  label: string;
  received: number;
  total: number;
  done: boolean;
  error?: string;
}

export interface Settings {
  userName: string;
  voiceEnabled: boolean;
  /** Yanıt bitince otomatik tekrar dinle (sohbet modu) */
  continuous: boolean;
  tierOverride: LlmTier | null;
  temperature: number;
}

export interface AppState {
  phase: Phase;
  phaseDetail: string;
  activity: Activity;
  messages: UiMessage[];
  plan: ModelPlan | null;
  deviceName: string;
  llmReady: boolean;
  sttReady: boolean;
  ttsReady: boolean;
  downloads: Record<string, DownloadState>;
  stats: LiveStats | null;
  tokensPerSec: number;
  settings: Settings;
  tab: 'core' | 'system' | 'vault' | 'setup';
  toast: string | null;
}

const initial: AppState = {
  phase: 'boot',
  phaseDetail: 'Sistemler başlatılıyor',
  activity: 'idle',
  messages: [],
  plan: null,
  deviceName: '',
  llmReady: false,
  sttReady: false,
  ttsReady: false,
  downloads: {},
  stats: null,
  tokensPerSec: 0,
  settings: { userName: '', voiceEnabled: true, continuous: false, tierOverride: null, temperature: 0.6 },
  tab: 'core',
  toast: null,
};

let state: AppState = initial;
const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  listeners.forEach((l) => l());
}

export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(selector: (s: AppState) => T, equal: (a: T, b: T) => boolean = Object.is): T {
  const last = useRef<{ v: T } | null>(null);
  const get = () => {
    const v = selector(state);
    if (last.current && equal(last.current.v, v)) return last.current.v;
    last.current = { v };
    return v;
  };
  return useSyncExternalStore(subscribe, get, get);
}

export function shallow<T extends object>(a: T, b: T): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof T)[];
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.is(a[k], b[k]));
}

// ---- Mesaj yardımcıları ----
let seq = 0;
export function newId(): string {
  seq += 1;
  return `${Date.now().toString(36)}-${seq}`;
}

export function pushMessage(m: Omit<UiMessage, 'id'> & { id?: string }): string {
  const id = m.id ?? newId();
  setState((s) => ({ messages: [...s.messages.slice(-80), { ...m, id }] }));
  return id;
}

export function updateMessage(id: string, patch: Partial<UiMessage>): void {
  setState((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }));
}

export function toast(text: string): void {
  setState({ toast: text });
  setTimeout(() => { if (state.toast === text) setState({ toast: null }); }, 3500);
}

// ---- Yüksek frekanslı ses seviyesi kanalı (React yeniden çizimi olmadan) ----
type LevelListener = (level: number) => void;
const levelListeners = new Set<LevelListener>();
export const levelBus = {
  emit(level: number) { levelListeners.forEach((l) => l(level)); },
  subscribe(l: LevelListener) { levelListeners.add(l); return () => { levelListeners.delete(l); }; },
};
