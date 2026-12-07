/** Bağımlılıksız küçük global durum deposu (useSyncExternalStore). */
import { useSyncExternalStore } from 'react';
import type { DeviceProfile, Recommendation } from '../core/deviceAnalyzer';
import type { LiveStats } from '../../modules/jarvis-system';

export type AssistantStatus =
  | 'booting'
  | 'needs_setup'
  | 'loading'
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking'
  | 'error';

export interface UiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  ts: number;
  /** Komut ile gerçekleştirilen eylem (ör. "ALARM 07:00") */
  action?: string;
}

export interface DownloadState {
  id: string;
  label: string;
  bytesWritten: number;
  totalBytes: number;
  status: 'idle' | 'downloading' | 'paused' | 'done' | 'error';
  error?: string;
}

export interface AppState {
  status: AssistantStatus;
  statusDetail: string;
  messages: UiMessage[];
  streamingText: string;
  profile: DeviceProfile | null;
  recommendation: Recommendation | null;
  activeLlmId: string | null;
  activeWhisperId: string | null;
  installed: Record<string, number>;
  downloads: Record<string, DownloadState>;
  live: LiveStats | null;
  llmStats: { tokensPerSec: number; gpu: boolean; device: string; ctx: number; threads: number } | null;
  ttsEngine: 'piper' | 'system' | 'none';
  settings: { autoSpeak: boolean; handsFree: boolean; speechRate: number };
}

let state: AppState = {
  status: 'booting',
  statusDetail: 'Sistemler başlatılıyor…',
  messages: [],
  streamingText: '',
  profile: null,
  recommendation: null,
  activeLlmId: null,
  activeWhisperId: null,
  installed: {},
  downloads: {},
  live: null,
  llmStats: null,
  ttsEngine: 'none',
  settings: { autoSpeak: true, handsFree: false, speechRate: 1.0 },
};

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

export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/**
 * Yüksek frekanslı ses seviyesi (mikrofon/konuşma) için ayrı kanal:
 * React yeniden çizimi tetiklemeden doğrudan Animated değerlerini besler.
 */
type LevelListener = (level: number, source: 'mic' | 'voice') => void;
const levelListeners = new Set<LevelListener>();

export const levelBus = {
  emit(level: number, source: 'mic' | 'voice') {
    levelListeners.forEach((l) => l(level, source));
  },
  on(l: LevelListener): () => void {
    levelListeners.add(l);
    return () => levelListeners.delete(l);
  },
};

let idCounter = 0;
export function newId(): string {
  idCounter += 1;
  return `${Date.now().toString(36)}-${idCounter}`;
}

export function pushMessage(m: Omit<UiMessage, 'id' | 'ts'> & { ts?: number }): UiMessage {
  const msg: UiMessage = { id: newId(), ts: m.ts ?? Date.now(), ...m };
  setState((s) => ({ messages: [...s.messages.slice(-199), msg] }));
  return msg;
}
