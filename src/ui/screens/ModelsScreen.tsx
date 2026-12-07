/** Model yöneticisi: cihaz analizi, önerilen model, indirme ilerlemesi, model değiştirme, ayarlar. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { BarMeter, Panel, styles as hs } from '../components/Hud';
import { LLM_SIZES, WHISPER_CATALOG, llmVariant } from '../../core/modelCatalog';
import { useStore } from '../../state/store';
import { installModels, selectModels, updateSettings } from '../../services/assistant';
import { deleteModel, downloadModel, installedPath, pauseDownload, resumeDownload } from '../../services/models';
import { C, FONT, fmtBytes } from '../theme';

const TIER_LABEL = { giris: 'GİRİŞ', orta: 'ORTA', ust: 'ÜST', amiral: 'AMİRAL GEMİSİ' } as const;

export default function ModelsScreen() {
  const rec = useStore((s) => s.recommendation);
  const profile = useStore((s) => s.profile);
  const status = useStore((s) => s.status);
  const detail = useStore((s) => s.statusDetail);
  const activeLlm = useStore((s) => s.activeLlmId);
  const activeWhisper = useStore((s) => s.activeWhisperId);
  const downloads = useStore((s) => s.downloads);
  const settings = useStore((s) => s.settings);
  useStore((s) => s.installed); // kurulu dosyalar değişince yeniden çiz

  if (!rec || !profile) {
    return (
      <View style={[hs.center, { flex: 1 }]}>
        <Text style={hs.dim}>Cihaz analiz ediliyor…</Text>
      </View>
    );
  }

  const quant = rec.llm.quant;
  const llmOptions = LLM_SIZES.map((size) => llmVariant(size, quant));
  const busy = status === 'loading';

  return (
    <ScrollView contentContainerStyle={{ padding: 14 }}>
      <Panel title="CİHAZ ANALİZİ" right={<Text style={[hs.dim, { color: C.green }]}>{TIER_LABEL[rec.tier]}</Text>}>
        <Text style={[hs.text, { marginBottom: 6 }]}>{profile.deviceName}</Text>
        {rec.reasons.map((r, i) => (
          <Text key={i} style={[hs.dim, { marginVertical: 2 }]}>
            ▸ {r}
          </Text>
        ))}
        {rec.warnings.map((w, i) => (
          <Text key={`w${i}`} style={[hs.dim, { color: C.amber, marginVertical: 2 }]}>
            ⚠ {w}
          </Text>
        ))}
      </Panel>

      {status === 'needs_setup' || busy ? (
        <Panel title="KURULUM">
          <Text style={[hs.text, { marginBottom: 8 }]}>
            Önerilen paket: {rec.llm.label} ({fmtBytes(rec.llm.approxBytes)}) + {rec.whisper.label} ({fmtBytes(rec.whisper.approxBytes)}).
            Bu adım için bir kez Wi-Fi gerekir; sonrasında JARVIS tamamen çevrimdışı çalışır.
          </Text>
          <Text style={[hs.dim, { marginBottom: 10 }]}>{detail}</Text>
          <Pressable style={[st.primary, busy && { opacity: 0.5 }]} disabled={busy} onPress={() => void installModels()}>
            <Text style={st.primaryText}>{busy ? 'KURULUYOR…' : 'ÇEKİRDEĞİ KUR VE BAŞLAT'}</Text>
          </Pressable>
        </Panel>
      ) : null}

      <Panel title="DİL MODELİ · QWEN 3.5">
        {llmOptions.map((v) => {
          const installed = !!installedPath(v.id);
          const recommended = v.id === rec.llm.id;
          const active = v.id === activeLlm;
          const dl = downloads[v.id];
          const tooBig = v.ramBytes > (profile.totalRamBytes ?? 0) * 0.65;
          return (
            <View key={v.id} style={[st.option, active && st.optionActive]}>
              <View style={{ flex: 1 }}>
                <Text style={[hs.text, { fontSize: 13 }]}>
                  {v.label}
                  {recommended ? '  ★ ÖNERİLEN' : ''}
                </Text>
                <Text style={hs.dim}>
                  {fmtBytes(v.approxBytes)} disk · ~{fmtBytes(v.ramBytes)} RAM{tooBig ? ' · bu cihaz için ağır' : ''}
                </Text>
                {dl && (dl.status === 'downloading' || dl.status === 'paused') ? (
                  <BarMeter
                    value={dl.totalBytes ? dl.bytesWritten / dl.totalBytes : 0}
                    label={dl.status === 'paused' ? 'DURAKLATILDI' : 'İNDİRİLİYOR'}
                    right={`${fmtBytes(dl.bytesWritten)} / ${fmtBytes(dl.totalBytes)}`}
                  />
                ) : null}
                {dl?.status === 'error' ? <Text style={[hs.dim, { color: C.red }]}>Hata: {dl.error}</Text> : null}
              </View>
              <ModelButtons
                id={v.id}
                installed={installed}
                active={active}
                downloading={dl?.status === 'downloading'}
                paused={dl?.status === 'paused'}
                onUse={() => void selectModels({ llmId: v.id })}
              />
            </View>
          );
        })}
      </Panel>

      <Panel title="SES TANIMA · WHISPER">
        {WHISPER_CATALOG.map((w) => {
          const installed = !!installedPath(w.id);
          const dl = downloads[w.id];
          return (
            <View key={w.id} style={[st.option, w.id === activeWhisper && st.optionActive]}>
              <View style={{ flex: 1 }}>
                <Text style={[hs.text, { fontSize: 13 }]}>
                  {w.label}
                  {w.id === rec.whisper.id ? '  ★' : ''}
                </Text>
                <Text style={hs.dim}>{fmtBytes(w.approxBytes)}</Text>
                {dl?.status === 'downloading' ? (
                  <BarMeter value={dl.totalBytes ? dl.bytesWritten / dl.totalBytes : 0} label="İNDİRİLİYOR" right={fmtBytes(dl.bytesWritten)} />
                ) : null}
              </View>
              <ModelButtons
                id={w.id}
                installed={installed}
                active={w.id === activeWhisper}
                downloading={dl?.status === 'downloading'}
                paused={dl?.status === 'paused'}
                onUse={() => void selectModels({ whisperId: w.id })}
              />
            </View>
          );
        })}
      </Panel>

      <Panel title="AYARLAR">
        <SettingRow label="Yanıtları sesli oku" value={settings.autoSpeak} onChange={(v) => void updateSettings({ autoSpeak: v })} />
        <SettingRow
          label="Eller serbest (yanıttan sonra tekrar dinle)"
          value={settings.handsFree}
          onChange={(v) => void updateSettings({ handsFree: v })}
        />
        <View style={st.rateRow}>
          <Text style={hs.dim}>KONUŞMA HIZI</Text>
          {[0.85, 1.0, 1.15, 1.3].map((r) => (
            <Pressable key={r} onPress={() => void updateSettings({ speechRate: r })} style={[st.rate, settings.speechRate === r && st.rateActive]}>
              <Text style={[st.rateText, settings.speechRate === r && { color: C.bg }]}>{r.toFixed(2)}×</Text>
            </Pressable>
          ))}
        </View>
      </Panel>
    </ScrollView>
  );
}

function ModelButtons({
  id,
  installed,
  active,
  downloading,
  paused,
  onUse,
}: {
  id: string;
  installed: boolean;
  active: boolean;
  downloading?: boolean;
  paused?: boolean;
  onUse: () => void;
}) {
  if (downloading) return <Btn label="DURAKLAT" onPress={() => void pauseDownload(id)} />;
  if (paused) return <Btn label="DEVAM" onPress={() => void resumeDownload(id)} />;
  if (!installed) return <Btn label="İNDİR" onPress={() => void downloadModel(id).catch(() => {})} />;
  if (active) return <Text style={[st.btnText, { color: C.green }]}>AKTİF</Text>;
  return (
    <View style={{ gap: 6 }}>
      <Btn label="KULLAN" onPress={onUse} />
      <Btn label="SİL" danger onPress={() => deleteModel(id)} />
    </View>
  );
}

function Btn({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[st.btn, danger && { borderColor: C.red }]}>
      <Text style={[st.btnText, danger && { color: C.red }]}>{label}</Text>
    </Pressable>
  );
}

function SettingRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={st.settingRow}>
      <Text style={[hs.text, { flex: 1, fontSize: 13 }]}>{label}</Text>
      <Switch value={value} onValueChange={onChange} thumbColor={value ? C.cyan : C.textDim} trackColor={{ true: C.cyanDim, false: '#222' }} />
    </View>
  );
}

const st = StyleSheet.create({
  primary: { borderWidth: 1.5, borderColor: C.cyan, paddingVertical: 14, alignItems: 'center', backgroundColor: 'rgba(0,229,255,0.1)' },
  primaryText: { color: C.cyan, fontFamily: FONT, letterSpacing: 3, fontWeight: '700' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: 'transparent',
    marginBottom: 6,
  },
  optionActive: { borderColor: C.green, backgroundColor: 'rgba(61,255,176,0.05)' },
  btn: { borderWidth: 1, borderColor: C.cyan, paddingHorizontal: 10, paddingVertical: 6, alignItems: 'center' },
  btnText: { color: C.cyan, fontFamily: FONT, fontSize: 10, letterSpacing: 1.5 },
  settingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  rateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, flexWrap: 'wrap' },
  rate: { borderWidth: 1, borderColor: C.panelBorder, paddingHorizontal: 8, paddingVertical: 5 },
  rateActive: { backgroundColor: C.cyan, borderColor: C.cyan },
  rateText: { color: C.text, fontFamily: FONT, fontSize: 11 },
});
