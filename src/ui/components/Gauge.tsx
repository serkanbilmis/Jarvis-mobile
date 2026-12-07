/** Dairesel HUD göstergesi (animasyonlu yay) */
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { C, MONO, pctColor } from '../theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  /** 0..1, bilinmiyorsa negatif */
  value: number;
  label: string;
  display: string;
  sub?: string;
  size?: number;
  color?: string;
}

export default function Gauge({ value, label, display, sub, size = 104, color }: Props) {
  const stroke = size * 0.075;
  const r = (size - stroke) / 2 - 4;
  const circ = 2 * Math.PI * r;
  const sweep = 0.75; // 270°
  const v = useSharedValue(0);
  const known = value >= 0;
  const col = color ?? (known ? pctColor(value) : C.textDim);

  useEffect(() => {
    v.value = withTiming(known ? Math.max(0, Math.min(1, value)) : 0, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [value, known, v]);

  const props = useAnimatedProps(() => ({
    strokeDashoffset: circ * sweep * (1 - v.value),
  }));

  return (
    <View style={[styles.wrap, { width: size }]}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '135deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={C.cyanFaint} strokeWidth={stroke} fill="none"
            strokeDasharray={`${circ * sweep} ${circ}`} strokeLinecap="round" />
          <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={stroke} fill="none"
            strokeDasharray={`${circ * sweep} ${circ}`} strokeLinecap="round" animatedProps={props} />
          <Circle cx={size / 2} cy={size / 2} r={r - stroke} stroke={col} strokeOpacity={0.25} strokeWidth={1}
            fill="none" strokeDasharray="2 4" />
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={[styles.value, { color: col, fontSize: size * 0.2 }]}>{display}</Text>
          {sub ? <Text style={styles.sub}>{sub}</Text> : null}
        </View>
      </View>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', margin: 6 },
  center: { alignItems: 'center', justifyContent: 'center' },
  value: { fontFamily: MONO, fontWeight: '700' },
  sub: { fontFamily: MONO, fontSize: 9, color: C.textDim, marginTop: 2 },
  label: { fontFamily: MONO, fontSize: 11, color: C.cyanDim, letterSpacing: 2, marginTop: -6 },
});
