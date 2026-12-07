/** Kurulum: donanım analizi, otomatik model seçimi, indirme/içe aktarma ve ayarlar */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Bar, HudButton, Panel, Row } from '../components/Hud';
import { shallow, useStore, toast } from '../../state/store';
import { LLM_MODELS, whisperBySize, type LlmTier } from '../../core/models';
import { changeTier, loadEngines, modelsPresent, saveSettings } from '../../services/assistant';
import { cancelDownload, deleteModel, downloadModel, hasModel, importModelFromPicker, listModelFiles } from '../../services/modelManager';
import { C, MONO } from '../theme';

const MB = 1024 ** 2;

function DownloadRow({ fileName, url, label, sizeGB, onDone }: {
  fileName: string; url: string; label: string; sizeGB: number; onDone: () => void;
}) {
  const dl = useStore((s) => s.downloads[fileName]);
  const [present, setPresent] = useState<boolean | null>(null);

  useEffect(() => { void hasModel(fileName).then(setPresent); }, [fileName, dl?.done]);

  const start = () => {
    downloadModel(fileName, url, label).then(onDone).catch((e) => toast(`İndirme hatası: ${e?.message ?? e}`));
  };
  const imp = () => {
    importModelFromPicker(fileName).then((ok) => { if (ok) onDone(); }).catch((e) => toast(String(e?.message ?? e)));
  };

  const pct = dl && dl.total > 0 ? dl.received / dl.total : 0;
  const busy = dl && !dl.done && !dl.error;

  return (
    <View style={styles.dl}>
      <Row k={label} v={present ? 'HAZIR ✓' : `~${sizeGB >= 1 ? `${sizeGB.toFixed(1)} GB` : `${Math.round(sizeGB * 1024)} MB`}`}
        color={present ? C.green : undefined} />
      <Text style={styles.file}>{fileName}</Text>
      {busy ? (
        <>
          <Bar value={pct} />
          <View style={styles.dlRow}>
            <Text style={styles.small}>
              {dl.total > 0 ? `${(dl.received / MB).toFixed(0)} / ${(dl.total / MB).toFixed(0)} MB · %${Math.round(pct * 100)}` : 'Bağlanıyor…'}
            </Text>
            <HudButton label="İPTAL" small color={C.red} onPress={() => { void cancelDownload(fileName); }} />
          </View>
        </>
      ) : present ? (
        <View style={styles.dlRow}>
          <View />
          <HudButton label="SİL" small color={C.red} onPress={() => { void deleteModel(fileName).then(() => setPresent(false)); }} />
        </View>
      ) : (
        <View style={styles.dlRow}>
          <HudButton label="İNDİR" small onPress={start} />
          <HudButton label="DOSYADAN İÇE AKTAR" small color={C.blue} onPress={imp} />
        </View>
      )}
      {dl?.error ? <Text style={styles.err}>{dl.error}</Text> : null}
    </View>
  );
}

export default function SetupScreen() {
  const { plan, phase, settings, llmReady, device } = useStore(
    (s) => ({ plan: s.plan, phase: s.phase, settings: s.settings, llmReady: s.llmReady, device: s.deviceName }),
    shallow,
  );
  const [ready, setReady] = useState(false);
  const [files, setFiles] = useState<{ name: string; bytes: number }[]>([]);
  const [name, setName] = useState(settings.userName);

  const check = () => {
    if (plan) void modelsPresent(plan).then(setReady);
    void listModelFiles().then(setFiles);
  };
  useEffect(check, [plan]);

  if (!plan) return <View style={styles.wrap}><Text style={styles.small}>Donanım analiz ediliyor…</Text></View>;
  const whisper = whisperBySize(plan.whisper);

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Text style={styles.h}>KURULUM VE MODELLER</Text>
      <Text style={styles.small}>{device}</Text>

      <Panel title="DONANIM ANALİZİ">
        <Row k="Önerilen dil modeli" v={plan.llm.label} color={C.cyan} />
        <Row k="Ses tanıma" v={whisper.label} />
        <Row k="Bağlam penceresi" v={`${plan.nCtx} token`} />
        <Row k="GPU (OpenCL)" v={plan.nGpuLayers > 0 ? 'denenecek' : 'yok, CPU'} />
        <Row k="Donanım puanı" v={`${plan.score}/100`} />
        {plan.notes.map((n, i) => <Text key={i} style={styles.note}>› {n}</Text>)}
        {!plan.supported ? <Text style={styles.err}>{plan.reason}</Text> : null}
      </Panel>

      <Panel title="MODEL KADEMESİ">
        <View style={styles.tiers}>
          <HudButton label="OTOMATİK" small color={settings.tierOverride === null ? C.cyan : C.textDim}
            onPress={() => { void changeTier(null).then(check); }} />
          {LLM_MODELS.map((m) => (
            <HudButton key={m.tier} label={m.tier} small
              color={settings.tierOverride === m.tier ? C.cyan : C.textDim}
              onPress={() => { void changeTier(m.tier as LlmTier).then(check); }} />
          ))}
        </View>
        <Text style={styles.small}>Büyük model = daha akıllı ama daha yavaş ve daha çok RAM. Otomatik seçim önerilir.</Text>
      </Panel>

      <Panel title="MODEL DOSYALARI (tek seferlik)">
        <DownloadRow fileName={plan.llm.fileName} url={plan.llm.url} label={plan.llm.label} sizeGB={plan.llm.sizeGB} onDone={check} />
        <DownloadRow fileName={whisper.fileName} url={whisper.url} label={whisper.label} sizeGB={whisper.sizeGB} onDone={check} />
        <Text style={styles.small}>
          İndirme yalnızca bir kez gerekir (Wi-Fi önerilir). İnternetsiz kurulum için dosyayı bilgisayardan telefona kopyalayıp
          "DOSYADAN İÇE AKTAR" ile seçin. Türkçe Piper sesi uygulamanın içinde gelir.
        </Text>
      </Panel>

      <HudButton
        label={llmReady ? 'SİSTEMLER ÇEVRİMİÇİ' : phase === 'loading' ? 'YÜKLENİYOR…' : 'SİSTEMLERİ BAŞLAT'}
        disabled={!ready || phase === 'loading' || llmReady}
        onPress={() => { void loadEngines(); }}
        style={{ marginBottom: 14 }}
      />

      <Panel title="TERCİHLER">
        <View style={styles.setRow}>
          <Text style={styles.setK}>Adınız</Text>
          <TextInput value={name} onChangeText={setName} onEndEditing={() => { void saveSettings({ userName: name.trim() }); }}
            placeholder="ör. Ali" placeholderTextColor={C.textDim} style={styles.input} />
        </View>
        <Toggle label="Sesli yanıt" value={settings.voiceEnabled} onChange={(v) => { void saveSettings({ voiceEnabled: v }); }} />
        <Toggle label="Sohbet modu (yanıttan sonra yine dinle)" value={settings.continuous} onChange={(v) => { void saveSettings({ continuous: v }); }} />
        <View style={styles.setRow}>
          <Text style={styles.setK}>Yaratıcılık: {settings.temperature.toFixed(1)}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <HudButton label="−" small onPress={() => { void saveSettings({ temperature: Math.max(0.1, +(settings.temperature - 0.1).toFixed(1)) }); }} />
            <HudButton label="+" small onPress={() => { void saveSettings({ temperature: Math.min(1.2, +(settings.temperature + 0.1).toFixed(1)) }); }} />
          </View>
        </View>
      </Panel>

      {files.length ? (
        <Panel title="CİHAZDAKİ MODEL DOSYALARI">
          {files.map((f) => <Row key={f.name} k={f.name} v={`${(f.bytes / MB).toFixed(0)} MB`} />)}
        </Panel>
      ) : null}
    </ScrollView>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.setRow}>
      <Text style={[styles.setK, { flex: 1 }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} thumbColor={value ? C.cyan : C.textDim} trackColor={{ true: C.cyanDim, false: C.cyanFaint }} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 14, paddingBottom: 40 },
  h: { fontFamily: MONO, color: C.cyan, fontSize: 16, letterSpacing: 4, fontWeight: '700' },
  small: { fontFamily: MONO, color: C.textDim, fontSize: 11, marginVertical: 4 },
  note: { fontFamily: MONO, color: C.cyanDim, fontSize: 11, marginTop: 2 },
  err: { fontFamily: MONO, color: C.red, fontSize: 11, marginTop: 6 },
  file: { fontFamily: MONO, color: C.textDim, fontSize: 9, marginBottom: 6 },
  dl: { paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.cyanFaint, marginBottom: 6 },
  dlRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 8 },
  tiers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  setRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6, gap: 10 },
  setK: { color: C.text, fontSize: 13 },
  input: { flex: 1, borderWidth: 1, borderColor: C.panelBorder, color: C.text, paddingHorizontal: 10, paddingVertical: 6 },
});
