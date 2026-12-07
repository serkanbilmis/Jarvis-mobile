import React, { useEffect } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as SplashScreen from 'expo-splash-screen';
import { boot } from './src/services/assistant';
import { setState, shallow, useStore, type AppState } from './src/state/store';
import CoreScreen from './src/ui/screens/CoreScreen';
import SystemScreen from './src/ui/screens/SystemScreen';
import VaultScreen from './src/ui/screens/VaultScreen';
import SetupScreen from './src/ui/screens/SetupScreen';
import ArcReactor from './src/ui/components/ArcReactor';
import { GridBackground, HudButton } from './src/ui/components/Hud';
import { C, MONO } from './src/ui/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const TABS: { key: AppState['tab']; label: string; glyph: string }[] = [
  { key: 'core', label: 'ÇEKİRDEK', glyph: '◉' },
  { key: 'system', label: 'SİSTEM', glyph: '▤' },
  { key: 'vault', label: 'ARŞİV', glyph: '◈' },
  { key: 'setup', label: 'KURULUM', glyph: '⚙' },
];

function TabBar() {
  const tab = useStore((s) => s.tab);
  return (
    <View style={styles.tabs}>
      {TABS.map((t) => {
        const on = t.key === tab;
        return (
          <Pressable key={t.key} style={styles.tab} onPress={() => setState({ tab: t.key })}
            accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[styles.glyph, { color: on ? C.cyan : C.textDim }]}>{t.glyph}</Text>
            <Text style={[styles.tabLabel, { color: on ? C.cyan : C.textDim }]}>{t.label}</Text>
            {on ? <View style={styles.tabLine} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function BootOverlay() {
  const { phase, detail } = useStore((s) => ({ phase: s.phase, detail: s.phaseDetail }), shallow);
  if (phase !== 'boot' && phase !== 'loading' && phase !== 'error') return null;
  return (
    <View style={styles.overlay}>
      <ArcReactor size={220} activity={phase === 'error' ? 'idle' : 'thinking'} />
      <Text style={styles.bootTitle}>J.A.R.V.I.S</Text>
      <Text style={[styles.bootDetail, phase === 'error' && { color: C.red }]}>{detail}</Text>
      {phase === 'error' ? (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <HudButton label="TEKRAR DENE" onPress={() => { void boot(); }} />
          <HudButton label="KURULUM" color={C.amber} onPress={() => setState({ phase: 'setup', tab: 'setup' })} />
        </View>
      ) : null}
    </View>
  );
}

function Toast() {
  const t = useStore((s) => s.toast);
  if (!t) return null;
  return <View style={styles.toast} pointerEvents="none"><Text style={styles.toastText}>{t}</Text></View>;
}

function Screens() {
  const tab = useStore((s) => s.tab);
  switch (tab) {
    case 'system': return <SystemScreen />;
    case 'vault': return <VaultScreen />;
    case 'setup': return <SetupScreen />;
    default: return <CoreScreen />;
  }
}

export default function App() {
  useEffect(() => {
    SplashScreen.hideAsync().catch(() => undefined);
    void boot();
  }, []);

  return (
    <SafeAreaProvider>
        <StatusBar barStyle="light-content" backgroundColor={C.bg} />
        <View style={styles.root}>
          <GridBackground />
          <SafeAreaView style={{ flex: 1 }} edges={['top', 'bottom']}>
            <View style={{ flex: 1 }}><Screens /></View>
            <TabBar />
          </SafeAreaView>
          <BootOverlay />
          <Toast />
        </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.panelBorder, backgroundColor: 'rgba(2,10,18,0.95)' },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  glyph: { fontSize: 18 },
  tabLabel: { fontFamily: MONO, fontSize: 9, letterSpacing: 2, marginTop: 2 },
  tabLine: { position: 'absolute', top: 0, height: 2, width: '60%', backgroundColor: C.cyan },
  overlay: {
    ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(2,6,13,0.96)', alignItems: 'center', justifyContent: 'center', padding: 24,
  },
  bootTitle: { fontFamily: MONO, color: C.cyan, fontSize: 26, letterSpacing: 10, marginTop: 20, fontWeight: '700' },
  bootDetail: { fontFamily: MONO, color: C.textDim, fontSize: 12, marginTop: 10, textAlign: 'center' },
  toast: {
    position: 'absolute', bottom: 90, alignSelf: 'center', borderWidth: 1, borderColor: C.cyan,
    backgroundColor: 'rgba(0,20,30,0.95)', paddingHorizontal: 16, paddingVertical: 10, maxWidth: '86%',
  },
  toastText: { fontFamily: MONO, color: C.text, fontSize: 12, textAlign: 'center' },
});
