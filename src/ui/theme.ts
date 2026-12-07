import { Platform } from 'react-native';
import type { AssistantStatus } from '../state/store';

export const C = {
  bg: '#02060C',
  bg2: '#061220',
  panel: 'rgba(0, 229, 255, 0.05)',
  panelBorder: 'rgba(0, 229, 255, 0.28)',
  cyan: '#00E5FF',
  cyanSoft: 'rgba(0, 229, 255, 0.55)',
  cyanDim: 'rgba(0, 229, 255, 0.18)',
  ice: '#C8F8FF',
  amber: '#FFB300',
  green: '#3DFFB0',
  red: '#FF3D5A',
  text: '#D8F6FF',
  textDim: '#6E9AAB',
  white: '#FFFFFF',
};

export const FONT = Platform.select({ android: 'monospace', default: 'Courier' });

export function statusColor(s: AssistantStatus): string {
  switch (s) {
    case 'listening':
      return C.green;
    case 'thinking':
    case 'transcribing':
    case 'loading':
    case 'booting':
      return C.amber;
    case 'error':
      return C.red;
    default:
      return C.cyan;
  }
}

export function statusLabel(s: AssistantStatus): string {
  return (
    {
      booting: 'BAŞLATILIYOR',
      needs_setup: 'KURULUM GEREKLİ',
      loading: 'YÜKLENİYOR',
      idle: 'HAZIR',
      listening: 'DİNLİYOR',
      transcribing: 'ÇÖZÜMLÜYOR',
      thinking: 'DÜŞÜNÜYOR',
      speaking: 'KONUŞUYOR',
      error: 'HATA',
    } as const
  )[s];
}

export const fmtBytes = (b: number): string => {
  if (!b || b < 0) return '—';
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  return `${Math.round(b / 1024 ** 2)} MB`;
};
