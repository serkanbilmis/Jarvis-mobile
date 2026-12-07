/**
 * JARVIS "arc reactor" çekirdeği: dönen enerji halkaları, sese tepki veren
 * spektrum ve nabız atan çekirdek. Tüm animasyonlar UI iş parçacığında
 * (Reanimated worklet) çalışır; ses seviyesi levelBus'tan React çizimi
 * tetiklemeden aktarılır → 60 fps.
 */
import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg';
import { levelBus, type Activity } from '../../state/store';
import { activityColor } from '../theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface Props {
  size: number;
  activity: Activity;
  onPress?: () => void;
  onLongPress?: () => void;
}

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p = (a: number) => `${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${p(a0)} A ${r} ${r} 0 ${large} 1 ${p(a1)}`;
}

function useSpin(durationMs: number, reverse = false) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withRepeat(withTiming(1, { duration: durationMs, easing: Easing.linear }), -1, false);
  }, [durationMs, v]);
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${(reverse ? -360 : 360) * v.value}deg` }] }));
}

export default function ArcReactor({ size, activity, onPress, onLongPress }: Props) {
  const color = activityColor(activity);
  const c = size / 2;
  const level = useSharedValue(0);
  const phase = useSharedValue(0);
  const busy = useSharedValue(0);

  // Ses seviyesi → paylaşılan değer (yumuşatılmış)
  useEffect(() => levelBus.subscribe((l) => {
    level.value = withTiming(l, { duration: l > level.value ? 60 : 180 });
  }), [level]);

  useEffect(() => {
    phase.value = withRepeat(withTiming(1, { duration: 3000, easing: Easing.linear }), -1, false);
  }, [phase]);

  // Düşünürken nefes alan çekirdek
  useEffect(() => {
    busy.value = activity === 'thinking' || activity === 'transcribing'
      ? withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.sin) }), -1, true)
      : withTiming(0, { duration: 300 });
  }, [activity, busy]);

  const fast = activity === 'thinking' || activity === 'transcribing';
  const spin1 = useSpin(fast ? 2500 : 14000);
  const spin2 = useSpin(fast ? 1800 : 9000, true);
  const spin3 = useSpin(fast ? 4000 : 22000);

  // Sese tepki veren radyal spektrum (tek Path → tek native güncelleme)
  const BARS = 64;
  const rIn = size * 0.33;
  const spectrumProps = useAnimatedProps(() => {
    const t = phase.value * Math.PI * 2;
    const l = level.value;
    let d = '';
    for (let i = 0; i < BARS; i++) {
      const a = (i / BARS) * Math.PI * 2 - Math.PI / 2;
      const n = 0.55 + 0.45 * Math.sin(i * 1.7 + t * 3) * Math.cos(i * 0.6 - t * 2);
      const len = size * (0.012 + l * 0.11 * n + busy.value * 0.015);
      const x0 = c + rIn * Math.cos(a), y0 = c + rIn * Math.sin(a);
      const x1 = c + (rIn + len) * Math.cos(a), y1 = c + (rIn + len) * Math.sin(a);
      d += `M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    return { d, strokeOpacity: 0.45 + l * 0.55 };
  });

  const coreProps = useAnimatedProps(() => ({
    r: size * (0.085 + level.value * 0.04 + busy.value * 0.012),
  }));
  const glowProps = useAnimatedProps(() => ({
    r: size * (0.16 + level.value * 0.09),
    opacity: 0.35 + level.value * 0.5 + busy.value * 0.15,
  }));
  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(1 + level.value * 0.06, { damping: 12, stiffness: 180 }) }],
  }));

  // Statik geometri (bir kez hesaplanır)
  const geo = useMemo(() => {
    const segs: string[] = [];
    const r1 = size * 0.46;
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2 + 0.04;
      segs.push(arcPath(c, c, r1, a0, a0 + (Math.PI * 2) / 12 - 0.12));
    }
    const ticks: string[] = [];
    const r2 = size * 0.40;
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2;
      const len = i % 10 === 0 ? size * 0.03 : size * 0.012;
      ticks.push(`M${c + r2 * Math.cos(a)} ${c + r2 * Math.sin(a)}L${c + (r2 - len) * Math.cos(a)} ${c + (r2 - len) * Math.sin(a)}`);
    }
    const r3 = size * 0.27;
    const arcs3 = [
      arcPath(c, c, r3, 0, Math.PI * 0.6),
      arcPath(c, c, r3, Math.PI * 0.8, Math.PI * 1.25),
      arcPath(c, c, r3, Math.PI * 1.4, Math.PI * 1.9),
    ];
    // Çekirdeği çevreleyen 10 "bobin" segmenti
    const coils: string[] = [];
    const rc = size * 0.2;
    for (let i = 0; i < 10; i++) {
      const a0 = (i / 10) * Math.PI * 2 + 0.06;
      coils.push(arcPath(c, c, rc, a0, a0 + (Math.PI * 2) / 10 - 0.14));
    }
    return { segs: segs.join(' '), ticks: ticks.join(' '), arcs3: arcs3.join(' '), coils: coils.join(' ') };
  }, [size, c]);

  const layer = [StyleSheet.absoluteFill, { width: size, height: size }];

  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={450} hitSlop={10}
      accessibilityRole="button" accessibilityLabel="JARVIS ile konuş">
      <Animated.View style={[{ width: size, height: size }, pulseStyle]}>
        {/* Parıltı + çekirdek */}
        <View style={layer}>
          <Svg width={size} height={size}>
            <Defs>
              <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={color} stopOpacity={0.9} />
                <Stop offset="45%" stopColor={color} stopOpacity={0.25} />
                <Stop offset="100%" stopColor={color} stopOpacity={0} />
              </RadialGradient>
              <RadialGradient id="core" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#FFFFFF" stopOpacity={1} />
                <Stop offset="55%" stopColor={color} stopOpacity={0.95} />
                <Stop offset="100%" stopColor={color} stopOpacity={0.2} />
              </RadialGradient>
            </Defs>
            <AnimatedCircle cx={c} cy={c} fill="url(#glow)" animatedProps={glowProps} />
            <AnimatedPath stroke={color} strokeWidth={size * 0.006} strokeLinecap="round" animatedProps={spectrumProps} />
            <AnimatedCircle cx={c} cy={c} fill="url(#core)" animatedProps={coreProps} />
            <Circle cx={c} cy={c} r={size * 0.135} stroke={color} strokeOpacity={0.6} strokeWidth={1.2} fill="none" />
          </Svg>
        </View>

        {/* Dış segmentli halka */}
        <Animated.View style={[layer, spin1]}>
          <Svg width={size} height={size}>
            <Path d={geo.segs} stroke={color} strokeOpacity={0.85} strokeWidth={size * 0.014} fill="none" />
            <Circle cx={c} cy={c} r={size * 0.485} stroke={color} strokeOpacity={0.25} strokeWidth={1} fill="none" strokeDasharray="2 6" />
          </Svg>
        </Animated.View>

        {/* Ölçek çizgileri (ters yön) */}
        <Animated.View style={[layer, spin2]}>
          <Svg width={size} height={size}>
            <Path d={geo.ticks} stroke={color} strokeOpacity={0.55} strokeWidth={1.2} fill="none" />
          </Svg>
        </Animated.View>

        {/* İç yaylar + bobinler */}
        <Animated.View style={[layer, spin3]}>
          <Svg width={size} height={size}>
            <G>
              <Path d={geo.arcs3} stroke={color} strokeOpacity={0.9} strokeWidth={size * 0.01} strokeLinecap="round" fill="none" />
              <Path d={geo.coils} stroke={color} strokeOpacity={0.7} strokeWidth={size * 0.028} fill="none" />
            </G>
          </Svg>
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}
