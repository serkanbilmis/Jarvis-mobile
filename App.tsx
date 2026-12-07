import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, Line, RadialGradient, Rect, Stop } from 'react-native-svg';
import HudScreen from './src/ui/screens/HudScreen';
import PanelScreen from './src/ui/screens/PanelScreen';
import MemoryScreen from './src/ui/screens/MemoryScreen';
import ModelsScreen from './src/ui/screens/ModelsScreen';
import { boot, startLiveStats } from './src/services/assistant';
import { useStore } from './src/state/store';
import { C, FONT } from './src/ui/theme';

type Tab = 'hud' | 'panel' | 'memory' | 'models';
const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'hud', label: 'JARVIS', icon: '◎' },
  { key: 'panel', label: 'PANEL', icon: '▤' },
  { key: 'memory', label: 'HAFIZA', icon: '◈' },
  { key: 'models', label: 'ÇEKİRDEK', icon: '⬡' },
];

function Backdrop() {
  const lines = Array.from({ length: 14 }, (_, i) => i);
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <RadialGradient id="bg" cx="50%" cy="30%" r="80%">
          <Stop offset="0%" stopColor="#06233A" stopOpacity={1} />
          <Stop offset="100%" stopColor={C.bg} stopOpacity={1} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill="url(#bg)" />
      {lines.map((i) => (
        <Line key={`h${i}`} x1="0" x2="100%" y1={`${(i + 1) * 7}%`} y2={`${(i + 1) * 7}%`} stroke={C.cyan} strokeOpacity={0.035} />
      ))}
      {lines.slice(0, 8).map((i) => (
        <Line key={`v${i}`} y1="0" y2="100%" x1={`${(i + 1) * 12}%`} x2={`${(i + 1) * 12}%`} stroke={C.cyan} strokeOpacity={0.035} />
      ))}
    </Svg>
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('hud');
  const status = useStore((s) => s.status);

  useEffect(() => {
    void boot();
  }, []);

  // Kurulum gerekiyorsa çekirdek sekmesine yönlendir
  useEffect(() => {
    if (status === 'needs_setup') setTab('models');
  }, [status]);

  // Panel açıkken telemetri 1 sn, diğer ekranlarda 3 sn aralıkla (pil dostu)
  useEffect(() => startLiveStats(tab === 'panel' ? 1000 : 3000), [tab]);

  return (
    <SafeAreaProvider>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Backdrop />
        <StatusBar style="light" />
        <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
          <View style={{ flex: 1 }}>
            {tab === 'hud' && <HudScreen />}
            {tab === 'panel' && <PanelScreen />}
            {tab === 'memory' && <MemoryScreen />}
            {tab === 'models' && <ModelsScreen />}
          </View>
          <View style={styles.tabBar}>
            {TABS.map((t) => {
              const active = t.key === tab;
              return (
                <Pressable key={t.key} style={styles.tab} onPress={() => setTab(t.key)}>
                  <Text style={[styles.tabIcon, active && styles.active]}>{t.icon}</Text>
                  <Text style={[styles.tabLabel, active && styles.active]}>{t.label}</Text>
                  {active ? <View style={styles.indicator} /> : null}
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: C.panelBorder,
    backgroundColor: 'rgba(2,6,12,0.92)',
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  tabIcon: { color: C.textDim, fontSize: 18 },
  tabLabel: { color: C.textDim, fontFamily: FONT, fontSize: 9, letterSpacing: 2, marginTop: 2 },
  active: { color: C.cyan },
  indicator: { position: 'absolute', top: 0, height: 2, width: '50%', backgroundColor: C.cyan },
});
