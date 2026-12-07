/** Ana ekran: reaktör çekirdeği, durum, canlı mini göstergeler ve sohbet */
import React, { useEffect, useRef, useState } from 'react';
import {
  FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import ArcReactor from '../components/ArcReactor';
import { Bar } from '../components/Hud';
import { shallow, useStore, type UiMessage } from '../../state/store';
import { handleUserText, interrupt, voiceTurn } from '../../services/assistant';
import { cpuLoadPercent } from '../../services/system';
import { C, MONO, activityColor, activityLabel, pctColor } from '../theme';

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  const p = (n: number) => String(n).padStart(2, '0');
  return <Text style={styles.clock}>{p(now.getHours())}:{p(now.getMinutes())}:{p(now.getSeconds())}</Text>;
}

function MiniStats() {
  const { stats, tps } = useStore((s) => ({ stats: s.stats, tps: s.tokensPerSec }), shallow);
  if (!stats) return null;
  const ram = 1 - stats.ramAvailBytes / stats.ramTotalBytes;
  const cpu = cpuLoadPercent(stats);
  const bat = stats.batteryPercent / 100;
  const items: [string, number, string][] = [
    ['RAM', ram, `${Math.round(ram * 100)}%`],
    ['CPU', cpu >= 0 ? cpu / 100 : 0, cpu >= 0 ? `${cpu}%` : '--'],
    ['PİL', bat, `${Math.round(bat * 100)}%${stats.charging ? '⚡' : ''}`],
  ];
  return (
    <View style={styles.mini}>
      {items.map(([k, v, d]) => (
        <View key={k} style={styles.miniItem}>
          <View style={styles.miniHead}>
            <Text style={styles.miniK}>{k}</Text>
            <Text style={[styles.miniV, { color: k === 'PİL' ? (bat < 0.2 ? C.red : C.cyan) : pctColor(v) }]}>{d}</Text>
          </View>
          <Bar value={v} color={k === 'PİL' ? (bat < 0.2 ? C.red : C.green) : pctColor(v)} height={3} />
        </View>
      ))}
      <View style={styles.miniItem}>
        <View style={styles.miniHead}>
          <Text style={styles.miniK}>TOK/S</Text>
          <Text style={styles.miniV}>{tps ? tps.toFixed(1) : '--'}</Text>
        </View>
        <Bar value={Math.min(1, tps / 30)} height={3} />
      </View>
    </View>
  );
}

function Bubble({ m }: { m: UiMessage }) {
  const user = m.role === 'user';
  return (
    <View style={[styles.bubble, user ? styles.user : styles.bot]}>
      <Text style={[styles.who, { color: user ? C.amber : C.cyan }]}>
        {user ? 'SİZ' : 'JARVIS'}
        {m.via ? <Text style={styles.via}>  [{m.via}{m.ms ? ` · ${(m.ms / 1000).toFixed(1)} sn` : ''}]</Text> : null}
      </Text>
      <Text style={styles.msg}>{m.text || (m.pending ? '▍' : '')}</Text>
    </View>
  );
}

export default function CoreScreen() {
  const { width, height } = useWindowDimensions();
  const { activity, messages, phase, detail, device } = useStore(
    (s) => ({ activity: s.activity, messages: s.messages, phase: s.phase, detail: s.phaseDetail, device: s.deviceName }),
    shallow,
  );
  const [text, setText] = useState('');
  const listRef = useRef<FlatList<UiMessage>>(null);
  const reactorSize = Math.min(width * 0.78, height * 0.36, 340);
  const ready = phase === 'ready';

  const send = () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    void handleUserText(t);
  };

  const data = [...messages].reverse();

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <View>
          <Text style={styles.brand}>J.A.R.V.I.S</Text>
          <Text style={styles.sub} numberOfLines={1}>{device || 'yerel yapay zekâ'} · çevrimdışı</Text>
        </View>
        <Clock />
      </View>

      <MiniStats />

      <View style={styles.reactorWrap}>
        <ArcReactor
          size={reactorSize}
          activity={activity}
          onPress={() => { if (ready) void voiceTurn(); }}
          onLongPress={interrupt}
        />
        <Text style={[styles.status, { color: activityColor(activity) }]}>
          {ready ? activityLabel(activity) : detail.toUpperCase()}
        </Text>
        <Text style={styles.hint}>
          {ready ? (activity === 'listening' ? 'bitirmek için dokunun' : 'konuşmak için çekirdeğe dokunun · durdurmak için basılı tutun') : ''}
        </Text>
      </View>

      <FlatList
        ref={listRef}
        style={styles.list}
        data={data}
        inverted
        keyExtractor={(m: UiMessage) => m.id}
        renderItem={({ item }: { item: UiMessage }) => <Bubble m={item} />}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews
        windowSize={7}
      />

      <View style={styles.inputRow}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={send}
          placeholder="Komut yazın… (ör. 7:30'a alarm kur)"
          placeholderTextColor={C.textDim}
          style={styles.input}
          returnKeyType="send"
          editable={ready}
        />
        <Pressable onPress={send} style={({ pressed }: { pressed: boolean }) => [styles.send, { opacity: pressed ? 0.5 : 1 }]} disabled={!ready}>
          <Text style={styles.sendText}>GÖNDER</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', paddingHorizontal: 16, paddingTop: 8 },
  brand: { fontFamily: MONO, color: C.cyan, fontSize: 22, letterSpacing: 6, fontWeight: '700' },
  sub: { fontFamily: MONO, color: C.textDim, fontSize: 10, maxWidth: 230 },
  clock: { fontFamily: MONO, color: C.cyan, fontSize: 18, letterSpacing: 2 },
  mini: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 10, gap: 8 },
  miniItem: { flex: 1 },
  miniHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  miniK: { fontFamily: MONO, color: C.textDim, fontSize: 9, letterSpacing: 1 },
  miniV: { fontFamily: MONO, color: C.cyan, fontSize: 9 },
  reactorWrap: { alignItems: 'center', paddingTop: 8 },
  status: { fontFamily: MONO, fontSize: 14, letterSpacing: 5, marginTop: 6, fontWeight: '700' },
  hint: { fontFamily: MONO, color: C.textDim, fontSize: 9, marginTop: 2, height: 14 },
  list: { flex: 1, paddingHorizontal: 12, marginTop: 6 },
  bubble: { padding: 10, marginVertical: 4, borderLeftWidth: 2, backgroundColor: 'rgba(0,30,45,0.45)' },
  user: { borderLeftColor: C.amber, marginLeft: 40 },
  bot: { borderLeftColor: C.cyan, marginRight: 24 },
  who: { fontFamily: MONO, fontSize: 10, letterSpacing: 2, marginBottom: 3 },
  via: { color: C.textDim, fontSize: 9, letterSpacing: 0 },
  msg: { color: C.text, fontSize: 15, lineHeight: 21 },
  inputRow: { flexDirection: 'row', padding: 10, gap: 8, borderTopWidth: 1, borderTopColor: C.panelBorder },
  input: {
    flex: 1, borderWidth: 1, borderColor: C.panelBorder, color: C.text, paddingHorizontal: 12, paddingVertical: 8,
    fontSize: 14, backgroundColor: 'rgba(0,20,30,0.6)',
  },
  send: { borderWidth: 1, borderColor: C.cyan, justifyContent: 'center', paddingHorizontal: 12 },
  sendText: { fontFamily: MONO, color: C.cyan, fontSize: 11, letterSpacing: 2, fontWeight: '700' },
});
