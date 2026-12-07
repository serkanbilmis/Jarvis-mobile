/** Canlı sistem göstergeleri ve donanım analizi */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Gauge from '../components/Gauge';
import { Bar, Panel, Row } from '../components/Hud';
import { shallow, useStore } from '../../state/store';
import { cpuLoadPercent, thermalLabel } from '../../services/system';
import { gpuEnabled } from '../../services/llm';
import { ttsMode } from '../../services/tts';
import { C, MONO, pctColor } from '../theme';

const GB = 1024 ** 3;
const fmt = (b: number) => `${(b / GB).toFixed(1)} GB`;

export default function SystemScreen() {
  const { stats, plan, device, tps, llmReady, sttReady } = useStore(
    (s) => ({ stats: s.stats, plan: s.plan, device: s.deviceName, tps: s.tokensPerSec, llmReady: s.llmReady, sttReady: s.sttReady }),
    shallow,
  );

  if (!stats) {
    return <View style={styles.empty}><Text style={styles.dim}>Telemetri bekleniyor…</Text></View>;
  }

  const ram = 1 - stats.ramAvailBytes / stats.ramTotalBytes;
  const stor = 1 - stats.storageFreeBytes / stats.storageTotalBytes;
  const cpu = cpuLoadPercent(stats);
  const thermal = stats.thermalStatus >= 0 ? stats.thermalStatus / 6 : -1;

  return (
    <ScrollView contentContainerStyle={styles.wrap}>
      <Text style={styles.h}>SİSTEM TELEMETRİSİ</Text>
      <Text style={styles.dim}>{device}</Text>

      <View style={styles.grid}>
        <Gauge value={ram} label="BELLEK" display={`${Math.round(ram * 100)}%`} sub={`${fmt(stats.ramTotalBytes - stats.ramAvailBytes)}`} />
        <Gauge value={cpu >= 0 ? cpu / 100 : -1} label="İŞLEMCİ" display={cpu >= 0 ? `${cpu}%` : '--'} sub="frekans yükü" />
        <Gauge value={stats.batteryPercent / 100} label="PİL"
          color={stats.batteryPercent < 20 ? C.red : C.green}
          display={`${Math.round(stats.batteryPercent)}%`} sub={stats.charging ? 'ŞARJ' : stats.batteryTempC > 0 ? `${stats.batteryTempC.toFixed(0)}°C` : (stats.powerSave ? 'DÜŞÜK GÜÇ' : '')} />
        <Gauge value={stor} label="DEPOLAMA" display={`${Math.round(stor * 100)}%`} sub={`${fmt(stats.storageFreeBytes)} boş`} />
        <Gauge value={thermal} label="TERMAL" display={thermalLabel(stats.thermalStatus).toUpperCase().slice(0, 6)}
          sub={stats.thermalHeadroom >= 0 ? `pay ${stats.thermalHeadroom.toFixed(2)}` : ''} />
        <Gauge value={Math.min(1, tps / 30)} label="LLM HIZI" color={C.blue} display={tps ? tps.toFixed(1) : '--'} sub="token/sn" />
      </View>

      <Panel title="ÇEKİRDEKLER">
        {stats.coreLoads.map((l, i) => (
          <View key={i} style={styles.coreRow}>
            <Text style={styles.coreK}>C{i}</Text>
            <View style={{ flex: 1 }}><Bar value={l >= 0 ? l : 0} color={pctColor(l)} /></View>
            <Text style={styles.coreV}>{stats.coreCurMHz[i] > 0 ? `${stats.coreCurMHz[i]} MHz` : '--'}</Text>
          </View>
        ))}
      </Panel>

      <Panel title="GÜÇ">
        {stats.batteryVoltageMv > 0 ? <Row k="Gerilim" v={`${(stats.batteryVoltageMv / 1000).toFixed(2)} V`} /> : null}
        {stats.batteryCurrentMa !== 0 ? <Row k="Akım" v={`${stats.batteryCurrentMa.toFixed(0)} mA`} /> : null}
        <Row k="Güç tasarrufu" v={stats.powerSave ? 'AÇIK' : 'kapalı'} color={stats.powerSave ? C.amber : undefined} />
        <Row k="Düşük bellek" v={stats.lowMemory ? 'EVET' : 'hayır'} color={stats.lowMemory ? C.red : undefined} />
        <Row k="Uygulama belleği" v={fmt(stats.appNativeHeapBytes)} />
      </Panel>

      {plan ? (
        <Panel title="YAPAY ZEKÂ ÇEKİRDEĞİ">
          <Row k="Dil modeli" v={plan.llm.label} />
          <Row k="Durum" v={llmReady ? `ÇEVRİMİÇİ (${gpuEnabled() ? 'GPU' : 'CPU'})` : 'yüklü değil'} color={llmReady ? C.green : C.amber} />
          <Row k="Bağlam / iş parçacığı" v={`${plan.nCtx} tok / ${plan.nThreads}`} />
          <Row k="Ses tanıma" v={`Whisper ${plan.whisper} ${sttReady ? '✓' : '…'}`} />
          <Row k="Seslendirme" v={ttsMode() === 'piper' ? 'Piper (Türkçe)' : ttsMode() === 'system' ? 'Sistem TTS' : '…'} />
          <Row k="Donanım puanı" v={`${plan.score}/100`} />
        </Panel>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 14, paddingBottom: 40 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  h: { fontFamily: MONO, color: C.cyan, fontSize: 16, letterSpacing: 4, fontWeight: '700' },
  dim: { fontFamily: MONO, color: C.textDim, fontSize: 11, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', marginBottom: 8 },
  coreRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 3 },
  coreK: { fontFamily: MONO, color: C.textDim, fontSize: 11, width: 24 },
  coreV: { fontFamily: MONO, color: C.text, fontSize: 10, width: 70, textAlign: 'right' },
});
