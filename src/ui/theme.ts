import { Platform } from 'react-native';
import type { Activity } from '../state/store';

export const C = {
  bg: '#02060D',
  bg2: '#061220',
  panel: 'rgba(0, 40, 60, 0.35)',
  panelBorder: 'rgba(0, 229, 255, 0.22)',
  cyan: '#00E5FF',
  cyanDim: 'rgba(0, 229, 255, 0.45)',
  cyanFaint: 'rgba(0, 229, 255, 0.12)',
  blue: '#2979FF',
  amber: '#FFB300',
  red: '#FF3D57',
  green: '#00E676',
  text: '#D8F6FF',
  textDim: '#6E95A6',
};

export const MONO = Platform.select({ android: 'monospace', ios: 'Menlo', default: 'monospace' });

export function activityColor(a: Activity): string {
  switch (a) {
    case 'listening': return C.cyan;
    case 'transcribing':
    case 'thinking': return C.amber;
    case 'speaking': return '#40C4FF';
    default: return C.cyan;
  }
}

export function activityLabel(a: Activity): string {
  switch (a) {
    case 'listening': return 'DİNLİYORUM';
    case 'transcribing': return 'SES ÇÖZÜMLENİYOR';
    case 'thinking': return 'DÜŞÜNÜYORUM';
    case 'speaking': return 'KONUŞUYOR';
    default: return 'HAZIR';
  }
}

export function pctColor(p: number): string {
  if (p >= 0.85) return C.red;
  if (p >= 0.65) return C.amber;
  return C.cyan;
}
