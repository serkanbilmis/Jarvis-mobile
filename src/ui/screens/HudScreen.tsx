/** Ana JARVIS ekranı: enerji çekirdeği, durum, sohbet akışı, mikrofon ve metin girişi. */
import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import ArcReactor from '../components/ArcReactor';
import { Blink, VoiceWave } from '../components/Hud';
import { useStore, type UiMessage } from '../../state/store';
import { handleText, stopAll, toggleListening, updateSettings } from '../../services/assistant';
import { C, FONT, statusColor, statusLabel } from '../theme';

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const p = (n: number) => String(n).padStart(2, '0');
  return <Text style={s.clock}>{`${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`}</Text>;
}

function TopBar() {
  const live = useStore((st) => st.live);
  const llmStats = useStore((st) => st.llmStats);
  const ram = live ? Math.round(((live.totalRamBytes - live.availRamBytes) / live.totalRamBytes) * 100) : null;
  return (
    <View style={s.topBar}>
      <View>
        <Text style={s.brand}>J.A.R.V.I.S</Text>
        <Text style={s.sub}>ÇEVRİMDIŞI · YEREL ÇEKİRDEK</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Clock />
        <Text style={s.sub}>
          {live ? `PİL ${live.batteryPercent}%${live.charging ? '⚡' : ''} · RAM ${ram}%` : '—'}
          {llmStats?.tokensPerSec ? ` · ${llmStats.tokensPerSec.toFixed(1)} t/s` : ''}
        </Text>
      </View>
    </View>
  );
}

function Bubble({ m }: { m: UiMessage }) {
  const isUser = m.role === 'user';
  const isSystem = m.role === 'system';
  return (
    <View style={[s.bubble, isUser ? s.userBubble : isSystem ? s.sysBubble : s.aiBubble]}>
      <Text style={[s.who, { color: isUser ? C.textDim : isSystem ? C.amber : C.cyan }]}>
        {isUser ? 'SİZ' : isSystem ? 'SİSTEM' : 'JARVIS'}
        {m.action ? `  ·  ${m.action}` : ''}
      </Text>
      <Text style={s.msg}>{m.text}</Text>
    </View>
  );
}

export default function HudScreen() {
  const { width } = useWindowDimensions();
  const status = useStore((st) => st.status);
  const detail = useStore((st) => st.statusDetail);
  const messages = useStore((st) => st.messages);
  const streaming = useStore((st) => st.streamingText);
  const handsFree = useStore((st) => st.settings.handsFree);
  const [input, setInput] = useState('');
  const listRef = useRef<FlatList<UiMessage>>(null);
  const color = statusColor(status);
  const ready = !['booting', 'needs_setup', 'loading', 'error'].includes(status);
  const listening = status === 'listening';
  const working = status === 'thinking' || status === 'speaking' || status === 'transcribing';

  const data = streaming
    ? [...messages, { id: 'stream', role: 'assistant' as const, text: `${streaming}▍`, ts: Date.now() }]
    : messages;

  const send = () => {
    const t = input.trim();
    if (!t) return;
    setInput('');
    void handleText(t, false);
  };

  const onMic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    void toggleListening();
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      <TopBar />
      <Pressable style={s.reactorWrap} onPress={ready ? onMic : undefined} onLongPress={working ? () => void stopAll() : undefined}>
        <ArcReactor size={Math.min(width * 0.68, 300)} />
      </Pressable>

      <View style={s.statusRow}>
        <Blink active={status !== 'idle' && status !== 'needs_setup'}>
          <Text style={[s.status, { color }]}>◉ {statusLabel(status)}</Text>
        </Blink>
        {detail ? <Text style={s.detail} numberOfLines={1}>{detail}</Text> : null}
      </View>
      <VoiceWave color={color} />

      <FlatList
        ref={listRef}
        style={s.list}
        contentContainerStyle={{ paddingBottom: 8 }}
        data={data}
        keyExtractor={(m) => m.id}
        renderItem={({ item }) => <Bubble m={item} />}
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        removeClippedSubviews
        windowSize={7}
      />

      <View style={s.inputRow}>
        <Pressable
          onPress={() => void updateSettings({ handsFree: !handsFree })}
          style={[s.chip, handsFree && { borderColor: C.green }]}
        >
          <Text style={[s.chipText, handsFree && { color: C.green }]}>{handsFree ? 'SERBEST' : 'BAS-KONUŞ'}</Text>
        </Pressable>
        <TextInput
          style={s.input}
          value={input}
          onChangeText={setInput}
          placeholder={ready ? 'Komut yazın…' : 'Sistem hazırlanıyor…'}
          placeholderTextColor={C.textDim}
          editable={ready}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        <Pressable
          onPress={working ? () => void stopAll() : input.trim() ? send : onMic}
          disabled={!ready}
          style={({ pressed }) => [
            s.mic,
            { borderColor: listening ? C.green : working ? C.amber : C.cyan, opacity: ready ? 1 : 0.4 },
            pressed && { transform: [{ scale: 0.94 }] },
          ]}
        >
          <Text style={[s.micIcon, { color: listening ? C.green : working ? C.amber : C.cyan }]}>
            {working ? '■' : input.trim() ? '➤' : listening ? '●' : '🎙'}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  topBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
  brand: { color: C.cyan, fontFamily: FONT, fontSize: 20, fontWeight: '700', letterSpacing: 4 },
  sub: { color: C.textDim, fontFamily: FONT, fontSize: 9, letterSpacing: 1.5, marginTop: 2 },
  clock: { color: C.text, fontFamily: FONT, fontSize: 16, letterSpacing: 2 },
  reactorWrap: { alignItems: 'center', marginTop: 4 },
  statusRow: { alignItems: 'center', marginTop: 2 },
  status: { fontFamily: FONT, fontSize: 13, letterSpacing: 4, fontWeight: '700' },
  detail: { color: C.textDim, fontFamily: FONT, fontSize: 10, marginTop: 2, maxWidth: '90%' },
  list: { flex: 1, paddingHorizontal: 12, marginTop: 4 },
  bubble: { padding: 10, marginVertical: 4, borderLeftWidth: 2, maxWidth: '92%' },
  aiBubble: { borderLeftColor: C.cyan, backgroundColor: 'rgba(0,229,255,0.06)', alignSelf: 'flex-start' },
  userBubble: { borderLeftColor: C.textDim, backgroundColor: 'rgba(255,255,255,0.04)', alignSelf: 'flex-end' },
  sysBubble: { borderLeftColor: C.amber, backgroundColor: 'rgba(255,179,0,0.06)', alignSelf: 'center' },
  who: { fontFamily: FONT, fontSize: 9, letterSpacing: 2, marginBottom: 3 },
  msg: { color: C.text, fontSize: 14, lineHeight: 20 },
  inputRow: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 8 },
  chip: { borderWidth: 1, borderColor: C.panelBorder, paddingHorizontal: 6, paddingVertical: 10 },
  chipText: { color: C.textDim, fontFamily: FONT, fontSize: 9, letterSpacing: 1 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.panelBorder,
    color: C.text,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: 'rgba(0,229,255,0.04)',
  },
  mic: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,229,255,0.08)',
  },
  micIcon: { fontSize: 22 },
});
