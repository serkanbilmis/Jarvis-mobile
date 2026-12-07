/** Ortak HUD parçaları: köşeli panel, başlık, düğme, ilerleme çubuğu, ızgara arka plan */
import React, { type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle, type StyleProp } from 'react-native';
import Svg, { Defs, Line, Pattern, Rect } from 'react-native-svg';
import { C, MONO } from '../theme';

export function Panel({ title, right, children, style }: {
  title?: string; right?: ReactNode; children: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.panel, style]}>
      <View style={[styles.corner, { top: -1, left: -1, borderTopWidth: 2, borderLeftWidth: 2 }]} />
      <View style={[styles.corner, { top: -1, right: -1, borderTopWidth: 2, borderRightWidth: 2 }]} />
      <View style={[styles.corner, { bottom: -1, left: -1, borderBottomWidth: 2, borderLeftWidth: 2 }]} />
      <View style={[styles.corner, { bottom: -1, right: -1, borderBottomWidth: 2, borderRightWidth: 2 }]} />
      {title ? (
        <View style={styles.titleRow}>
          <Text style={styles.title}>{'// '}{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function HudButton({ label, onPress, color = C.cyan, disabled, small, style }: {
  label: string; onPress: () => void; color?: string; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled}
      style={({ pressed }: { pressed: boolean }) => [styles.btn, small && styles.btnSmall, { borderColor: color, opacity: disabled ? 0.35 : pressed ? 0.6 : 1 }, style]}>
      <Text style={[styles.btnText, small && { fontSize: 11 }, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function Bar({ value, color = C.cyan, height = 6 }: { value: number; color?: string; height?: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={[styles.barTrack, { height }]}>
      <View style={[styles.barFill, { width: `${v * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

export function Row({ k, v, color }: { k: string; v: string; color?: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.k}>{k}</Text>
      <Text style={[styles.v, color ? { color } : null]} numberOfLines={1}>{v}</Text>
    </View>
  );
}

/** Hafif ızgara deseni: tek SVG, tek çizim */
export function GridBackground() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="grid" width={28} height={28} patternUnits="userSpaceOnUse">
            <Line x1={0} y1={0} x2={28} y2={0} stroke={C.cyan} strokeOpacity={0.05} strokeWidth={1} />
            <Line x1={0} y1={0} x2={0} y2={28} stroke={C.cyan} strokeOpacity={0.05} strokeWidth={1} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#grid)" />
      </Svg>
    </View>
  );
}

export const hud = StyleSheet.create({
  h1: { fontFamily: MONO, color: C.cyan, fontSize: 22, letterSpacing: 6, fontWeight: '700' },
  dim: { fontFamily: MONO, color: C.textDim, fontSize: 11 },
  text: { color: C.text, fontSize: 14 },
});

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1, borderColor: C.panelBorder, backgroundColor: C.panel, padding: 12, marginBottom: 12,
  },
  corner: { position: 'absolute', width: 10, height: 10, borderColor: C.cyan },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  title: { fontFamily: MONO, color: C.cyan, fontSize: 12, letterSpacing: 2 },
  btn: { borderWidth: 1, paddingVertical: 10, paddingHorizontal: 14, alignItems: 'center', backgroundColor: 'rgba(0,229,255,0.06)' },
  btnSmall: { paddingVertical: 6, paddingHorizontal: 10 },
  btnText: { fontFamily: MONO, fontSize: 13, letterSpacing: 2, fontWeight: '700' },
  barTrack: { backgroundColor: C.cyanFaint, width: '100%', overflow: 'hidden' },
  barFill: { height: '100%' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  k: { fontFamily: MONO, color: C.textDim, fontSize: 12 },
  v: { fontFamily: MONO, color: C.text, fontSize: 12, flexShrink: 1, marginLeft: 12, textAlign: 'right' },
});
