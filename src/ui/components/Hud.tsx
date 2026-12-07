/** HUD yapı taşları: köşeli panel, dairesel gösterge, çubuk gösterge, ses dalgası, başlık. */
import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { levelBus } from '../../state/store';
import { C, FONT } from '../theme';

export function Panel({ title, children, style, right }: { title?: string; children: React.ReactNode; style?: ViewStyle; right?: React.ReactNode }) {
  return (
    <View style={[styles.panel, style]}>
      <View style={[styles.corner, styles.tl]} />
      <View style={[styles.corner, styles.tr]} />
      <View style={[styles.corner, styles.bl]} />
      <View style={[styles.corner, styles.br]} />
      {title ? (
        <View style={styles.panelHead}>
          <Text style={styles.panelTitle}>{title}</Text>
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** 270°'lik dairesel gösterge; değer değişimi yumuşak animasyonla. */
export function RadialGauge({
  value,
  label,
  display,
  size = 104,
  color = C.cyan,
  warnAt = 0.85,
}: {
  value: number;
  label: string;
  display: string;
  size?: number;
  color?: string;
  warnAt?: number;
}) {
  const v = Math.max(0, Math.min(1, value || 0));
  const anim = useRef(new Animated.Value(v)).current;
  useEffect(() => {
    Animated.timing(anim, { toValue: v, duration: 600, useNativeDriver: false }).start();
  }, [v, anim]);

  const r = size * 0.4;
  const circ = 2 * Math.PI * r;
  const arc = circ * 0.75;
  const offset = anim.interpolate({ inputRange: [0, 1], outputRange: [arc, 0] });
  const tint = v >= warnAt ? C.red : color;

  return (
    <View style={{ width: size, alignItems: 'center' }}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '135deg' }] }}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={C.cyanDim}
            strokeWidth={size * 0.07}
            fill="none"
            strokeDasharray={`${arc} ${circ}`}
          />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={tint}
            strokeWidth={size * 0.07}
            fill="none"
            strokeDasharray={`${arc} ${circ}`}
            strokeDashoffset={offset}
          />
          <Circle cx={size / 2} cy={size / 2} r={r * 0.72} stroke={tint} strokeWidth={1} opacity={0.35} fill="none" strokeDasharray="2 4" />
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={[styles.gaugeValue, { color: tint, fontSize: size * 0.17 }]}>{display}</Text>
        </View>
      </View>
      <Text style={styles.gaugeLabel}>{label}</Text>
    </View>
  );
}

export function BarMeter({ value, label, right, color = C.cyan }: { value: number; label: string; right?: string; color?: string }) {
  const v = Math.max(0, Math.min(1, value || 0));
  return (
    <View style={{ marginVertical: 4 }}>
      <View style={styles.rowBetween}>
        <Text style={styles.meterLabel}>{label}</Text>
        {right ? <Text style={styles.meterRight}>{right}</Text> : null}
      </View>
      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${v * 100}%`, backgroundColor: v > 0.9 ? C.red : color }]} />
        {Array.from({ length: 19 }, (_, i) => (
          <View key={i} style={[styles.barTick, { left: `${(i + 1) * 5}%` }]} />
        ))}
      </View>
    </View>
  );
}

/** Mikrofon/konuşma seviyesine göre hareket eden çubuk dalga formu. */
export function VoiceWave({ bars = 28, height = 34, color = C.cyan }: { bars?: number; height?: number; color?: string }) {
  const values = useRef(Array.from({ length: bars }, () => new Animated.Value(0.05))).current;
  const weights = useRef(
    Array.from({ length: bars }, (_, i) => {
      const center = 1 - Math.abs(i - (bars - 1) / 2) / (bars / 2);
      return 0.35 + center * 0.65;
    }),
  ).current;
  useEffect(() => {
    let tick = 0;
    return levelBus.on((l) => {
      tick += 1;
      values.forEach((v, i) => {
        const jitter = 0.6 + 0.4 * Math.abs(Math.sin(tick * 0.7 + i * 1.3));
        v.setValue(Math.max(0.05, l * weights[i] * jitter));
      });
    });
  }, [values, weights]);
  return (
    <View style={{ height, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
      {values.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            width: 3,
            marginHorizontal: 1.5,
            height,
            borderRadius: 2,
            backgroundColor: color,
            opacity: 0.85,
            transform: [{ scaleY: v }],
          }}
        />
      ))}
    </View>
  );
}

export function Blink({ children, active }: { children: React.ReactNode; active: boolean }) {
  const o = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!active) {
      o.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 0.25, duration: 500, useNativeDriver: true }),
        Animated.timing(o, { toValue: 1, duration: 500, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, o]);
  return <Animated.View style={{ opacity: o }}>{children}</Animated.View>;
}

export const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderColor: C.panelBorder,
    backgroundColor: C.panel,
    padding: 12,
    marginBottom: 12,
  },
  corner: { position: 'absolute', width: 12, height: 12, borderColor: C.cyan },
  tl: { top: -1, left: -1, borderTopWidth: 2, borderLeftWidth: 2 },
  tr: { top: -1, right: -1, borderTopWidth: 2, borderRightWidth: 2 },
  bl: { bottom: -1, left: -1, borderBottomWidth: 2, borderLeftWidth: 2 },
  br: { bottom: -1, right: -1, borderBottomWidth: 2, borderRightWidth: 2 },
  panelHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  panelTitle: { color: C.cyan, fontFamily: FONT, fontSize: 12, letterSpacing: 3, fontWeight: '700' },
  center: { alignItems: 'center', justifyContent: 'center' },
  gaugeValue: { fontFamily: FONT, fontWeight: '700' },
  gaugeLabel: { color: C.textDim, fontFamily: FONT, fontSize: 10, letterSpacing: 2, marginTop: -6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between' },
  meterLabel: { color: C.textDim, fontFamily: FONT, fontSize: 11, letterSpacing: 1 },
  meterRight: { color: C.text, fontFamily: FONT, fontSize: 11 },
  barTrack: { height: 8, backgroundColor: C.cyanDim, marginTop: 4, overflow: 'hidden' },
  barFill: { height: '100%' },
  barTick: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: C.bg },
  text: { color: C.text, fontFamily: FONT, fontSize: 13 },
  dim: { color: C.textDim, fontFamily: FONT, fontSize: 11 },
});
