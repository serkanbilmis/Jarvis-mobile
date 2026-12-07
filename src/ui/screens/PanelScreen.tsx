/** Canlı kontrol paneli: RAM, CPU çekirdek frekansları, pil, sıcaklık, depolama, model performansı. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { BarMeter, Panel, RadialGauge, styles as hs } from '../components/Hud';
import { useStore } from '../../state/store';
import { C, fmtBytes } from '../theme';

const THERMAL = ['NORMAL', 'HAFİF', 'ORTA', 'YÜKSEK', 'KRİTİK', 'ACİL', 'KAPANMA'];

export default function PanelScreen() {
  const live = useStore((s) => s.live);
  const profile = useStore((s) => s.profile);
  const llmStats = useStore((s) => s.llmStats);
  const activeLlm = useStore((s) => s.activeLlmId);
  const tts = useStore((s) => s.ttsEngine);
  const whisper = useStore((s) => s.activeWhisperId);

  if (!live) {
    return (
      <View style={[hs.center, { flex: 1 }]}>
        <Text style={hs.dim}>Telemetri bekleniyor…</Text>
      </View>
    );
  }

  const ramUsed = live.totalRamBytes - live.availRamBytes;
  const storUsed = live.totalStorageBytes - live.freeStorageBytes;
  const maxF = profile?.maxCpuFreqMhz || Math.max(...live.cpuFreqsMhz, 1);
  const temp = live.batteryTempC;
  const thermalLabel = live.thermalStatus >= 0 ? THERMAL[live.thermalStatus] : '—';
  const appMem = live.appNativeHeapBytes + live.appJavaHeapBytes;

  return (
    <ScrollView contentContainerStyle={{ padding: 14 }}>
      <Panel title="ANA GÖSTERGELER">
        <View style={st.gauges}>
          <RadialGauge value={ramUsed / live.totalRamBytes} label="BELLEK" display={`${Math.round((ramUsed / live.totalRamBytes) * 100)}%`} />
          <RadialGauge
            value={live.batteryPercent / 100}
            label={live.charging ? 'ŞARJDA' : 'PİL'}
            display={`${live.batteryPercent}%`}
            color={live.batteryPercent < 20 ? C.red : C.green}
            warnAt={2}
          />
          <RadialGauge value={Math.min(1, temp / 50)} label="SICAKLIK" display={`${temp.toFixed(0)}°`} warnAt={0.84} color={C.amber} />
        </View>
      </Panel>

      <Panel title="İŞLEMCİ" right={<Text style={hs.dim}>{profile?.socModel ?? ''}</Text>}>
        <BarMeter value={live.appCpuPercent / 100} label="JARVIS CPU PAYI" right={`${live.appCpuPercent.toFixed(0)}%`} />
        {live.cpuFreqsMhz.map((f, i) => (
          <BarMeter
            key={i}
            value={f / maxF}
            label={`ÇEKİRDEK ${i}`}
            right={f ? `${(f / 1000).toFixed(2)} GHz` : 'KAPALI'}
            color={C.cyanSoft}
          />
        ))}
      </Panel>

      <Panel title="BELLEK VE DEPOLAMA">
        <BarMeter value={ramUsed / live.totalRamBytes} label="SİSTEM RAM" right={`${fmtBytes(ramUsed)} / ${fmtBytes(live.totalRamBytes)}`} />
        <BarMeter value={appMem / live.totalRamBytes} label="JARVIS YIĞINI" right={fmtBytes(appMem)} color={C.green} />
        <BarMeter value={storUsed / live.totalStorageBytes} label="DEPOLAMA" right={`${fmtBytes(live.freeStorageBytes)} boş`} />
        {live.lowMemory ? <Text style={[hs.dim, { color: C.red, marginTop: 6 }]}>⚠ Sistem düşük bellek durumunda</Text> : null}
      </Panel>

      <Panel title="YAPAY ZEKÂ ÇEKİRDEĞİ">
        <Row k="DİL MODELİ" v={activeLlm ?? '—'} />
        <Row k="HIZLANDIRMA" v={llmStats?.device ?? '—'} />
        <Row k="ÜRETİM HIZI" v={llmStats?.tokensPerSec ? `${llmStats.tokensPerSec.toFixed(1)} token/sn` : '—'} />
        <Row k="BAĞLAM" v={llmStats ? `${llmStats.ctx} token` : '—'} />
        <Row k="SES TANIMA" v={whisper ?? '—'} />
        <Row k="SESLENDİRME" v={tts === 'piper' ? 'Piper (yerel)' : tts === 'system' ? 'Android TTS (yedek)' : '—'} />
        <Row k="TERMAL" v={thermalLabel} warn={live.thermalStatus >= 3} />
        <Row k="GÜÇ TASARRUFU" v={live.powerSave ? 'AÇIK' : 'KAPALI'} />
      </Panel>
    </ScrollView>
  );
}

function Row({ k, v, warn }: { k: string; v: string; warn?: boolean }) {
  return (
    <View style={st.row}>
      <Text style={hs.dim}>{k}</Text>
      <Text style={[hs.text, { fontSize: 12, color: warn ? C.red : C.text, flexShrink: 1, textAlign: 'right' }]}>{v}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  gauges: { flexDirection: 'row', justifyContent: 'space-around' },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 5, gap: 12 },
});
