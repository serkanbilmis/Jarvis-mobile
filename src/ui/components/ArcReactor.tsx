/**
 * Sese tepki veren enerji çekirdeği: dönen enerji halkaları, nabız atan çekirdek,
 * dinlerken mikrofon seviyesine, konuşurken ses zarfına göre büyüyen ışıma.
 * Dönüşler native sürücüde (UI iş parçacığı) çalışır; JS meşgulken bile akıcıdır.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, RadialGradient, Stop } from 'react-native-svg';
import { levelBus, useStore } from '../../state/store';
import { C, statusColor } from '../theme';

interface Props {
  size: number;
}

function Ring({
  size,
  r,
  color,
  width,
  dash,
  opacity = 1,
}: {
  size: number;
  r: number;
  color: string;
  width: number;
  dash?: string;
  opacity?: number;
}) {
  return (
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap="butt"
        fill="none"
        opacity={opacity}
      />
    </Svg>
  );
}

function useSpin(durationMs: number, reverse = false) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    v.setValue(0);
    const loop = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: durationMs, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [durationMs, v]);
  return v.interpolate({ inputRange: [0, 1], outputRange: reverse ? ['360deg', '0deg'] : ['0deg', '360deg'] });
}

export default function ArcReactor({ size }: Props) {
  const status = useStore((s) => s.status);
  const color = statusColor(status);
  const active = status === 'thinking' || status === 'transcribing' || status === 'loading' || status === 'booting';
  const speed = active ? 0.35 : status === 'listening' ? 0.6 : 1;

  const spin1 = useSpin(18000 * speed);
  const spin2 = useSpin(11000 * speed, true);
  const spin3 = useSpin(26000 * speed);
  const spin4 = useSpin(6000 * speed, true);

  // Ses seviyesi → çekirdek ölçeği ve ışıma
  const level = useRef(new Animated.Value(0)).current;
  const smooth = useRef(0);
  useEffect(() => {
    return levelBus.on((l) => {
      // Hızlı yükselme, yavaş sönme
      smooth.current = l > smooth.current ? smooth.current * 0.4 + l * 0.6 : smooth.current * 0.85 + l * 0.15;
      level.setValue(smooth.current);
    });
  }, [level]);

  // Boşta "nefes alma"
  const breath = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breath, { toValue: 0, duration: 2200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breath]);

  const coreScale = Animated.add(
    breath.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.03] }),
    level.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }),
  );
  const glowOpacity = Animated.add(
    breath.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.55] }),
    level.interpolate({ inputRange: [0, 1], outputRange: [0, 0.45] }),
  );
  const glowScale = level.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] });

  const s = size;
  const c = s / 2;
  const spokes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI * 2) / 12;
        return {
          x1: c + Math.cos(a) * s * 0.14,
          y1: c + Math.sin(a) * s * 0.14,
          x2: c + Math.cos(a) * s * 0.215,
          y2: c + Math.sin(a) * s * 0.215,
        };
      }),
    [c, s],
  );
  const ticks = useMemo(
    () =>
      Array.from({ length: 60 }, (_, i) => {
        const a = (i * Math.PI * 2) / 60;
        const inner = i % 5 === 0 ? 0.445 : 0.46;
        return {
          x1: c + Math.cos(a) * s * inner,
          y1: c + Math.sin(a) * s * inner,
          x2: c + Math.cos(a) * s * 0.475,
          y2: c + Math.sin(a) * s * 0.475,
          major: i % 5 === 0,
        };
      }),
    [c, s],
  );

  const circ = (r: number) => 2 * Math.PI * r;

  return (
    <View style={{ width: s, height: s }}>
      {/* Dış ışıma */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: glowOpacity, transform: [{ scale: glowScale }] }]}>
        <Svg width={s} height={s}>
          <Defs>
            <RadialGradient id="glow" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={color} stopOpacity={0.55} />
              <Stop offset="45%" stopColor={color} stopOpacity={0.12} />
              <Stop offset="100%" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={c} cy={c} r={s * 0.5} fill="url(#glow)" />
        </Svg>
      </Animated.View>

      {/* Ölçek halkası */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin3 }] }]}>
        <Svg width={s} height={s}>
          <G>
            {ticks.map((t, i) => (
              <Line
                key={i}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                stroke={color}
                strokeWidth={t.major ? 2 : 1}
                opacity={t.major ? 0.9 : 0.4}
              />
            ))}
          </G>
        </Svg>
      </Animated.View>

      {/* Enerji halkaları */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin1 }] }]}>
        <Ring size={s} r={s * 0.4} color={color} width={s * 0.022} dash={`${circ(s * 0.4) / 36} ${circ(s * 0.4) / 72}`} />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin2 }] }]}>
        <Ring
          size={s}
          r={s * 0.345}
          color={color}
          width={s * 0.008}
          dash={`${circ(s * 0.345) * 0.22} ${circ(s * 0.345) * 0.03}`}
          opacity={0.8}
        />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin4 }] }]}>
        <Ring
          size={s}
          r={s * 0.3}
          color={C.ice}
          width={s * 0.004}
          dash={`${circ(s * 0.3) * 0.08} ${circ(s * 0.3) * 0.17}`}
          opacity={0.7}
        />
      </Animated.View>

      {/* Çekirdek */}
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: coreScale }] }]}>
        <Svg width={s} height={s}>
          <Defs>
            <RadialGradient id="core" cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor={C.white} stopOpacity={1} />
              <Stop offset="35%" stopColor={C.ice} stopOpacity={1} />
              <Stop offset="70%" stopColor={color} stopOpacity={0.9} />
              <Stop offset="100%" stopColor={color} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={c} cy={c} r={s * 0.23} fill="none" stroke={color} strokeWidth={s * 0.012} opacity={0.9} />
          {spokes.map((p, i) => (
            <Line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={color} strokeWidth={s * 0.012} opacity={0.85} />
          ))}
          <Circle cx={c} cy={c} r={s * 0.14} fill="url(#core)" />
        </Svg>
      </Animated.View>
    </View>
  );
}
