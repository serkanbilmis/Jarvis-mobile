/** Arşiv: notlar, hatırlatıcılar ve JARVIS'in hafızası (SQLite) */
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { HudButton, Panel } from '../components/Hud';
import * as db from '../../services/db';
import { cancelReminder } from '../../services/notifications';
import { newSession } from '../../services/assistant';
import { useStore } from '../../state/store';
import { turkishDate, turkishTime } from '../../core/prompt';
import { C, MONO } from '../theme';

export default function VaultScreen() {
  const [notes, setNotes] = useState<db.Note[]>([]);
  const [reminders, setReminders] = useState<db.Reminder[]>([]);
  const [facts, setFacts] = useState<{ id: number; content: string }[]>([]);
  const [count, setCount] = useState(0);
  const [draft, setDraft] = useState('');
  const msgLen = useStore((s) => s.messages.length);

  const refresh = useCallback(async () => {
    const [n, r, f, c] = await Promise.all([db.listNotes(), db.upcomingReminders(), db.listFacts(), db.messageCount()]);
    setNotes(n); setReminders(r); setFacts(f); setCount(c);
  }, []);

  useEffect(() => { void refresh(); }, [refresh, msgLen]);

  const addNote = async () => {
    if (!draft.trim()) return;
    await db.addNote(draft.trim());
    setDraft('');
    void refresh();
  };

  const confirm = (title: string, fn: () => Promise<void>) =>
    Alert.alert(title, 'Bu işlem geri alınamaz.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => { void fn().then(refresh); } },
    ]);

  return (
    <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
      <Text style={styles.h}>ARŞİV</Text>

      <Panel title={`NOTLAR (${notes.length})`}>
        <View style={styles.addRow}>
          <TextInput value={draft} onChangeText={setDraft} placeholder="Yeni not…" placeholderTextColor={C.textDim}
            style={styles.input} onSubmitEditing={addNote} />
          <HudButton label="EKLE" onPress={addNote} small />
        </View>
        {notes.map((n) => (
          <Item key={n.id} text={n.content} meta={`${turkishDate(new Date(n.created_at))} ${turkishTime(new Date(n.created_at))}`}
            onDelete={() => confirm('Not silinsin mi?', () => db.deleteNote(n.id))} />
        ))}
        {!notes.length ? <Text style={styles.dim}>"Not al: …" diyerek sesle ekleyebilirsiniz.</Text> : null}
      </Panel>

      <Panel title={`HATIRLATICILAR (${reminders.length})`}>
        {reminders.map((r) => (
          <Item key={r.id} text={r.text} meta={`${turkishDate(new Date(r.at))} ${turkishTime(new Date(r.at))}`}
            onDelete={() => confirm('Hatırlatıcı iptal edilsin mi?', async () => {
              const x = await db.deleteReminder(r.id);
              if (x?.notification_id) await cancelReminder(x.notification_id);
            })} />
        ))}
        {!reminders.length ? <Text style={styles.dim}>"10 dakika sonra su içmeyi hatırlat" deneyin.</Text> : null}
      </Panel>

      <Panel title={`HAFIZA (${facts.length} bilgi · ${count} mesaj)`}>
        {facts.map((f) => (
          <Item key={f.id} text={f.content} onDelete={() => confirm('Bilgi unutulsun mu?', () => db.deleteFact(f.id))} />
        ))}
        {!facts.length ? <Text style={styles.dim}>"Hatırla: en sevdiğim renk mavi" gibi komutlarla öğretin.</Text> : null}
        <View style={styles.btns}>
          <HudButton label="YENİ OTURUM" small onPress={() => { void newSession(); }} />
          <HudButton label="SOHBETLERİ SİL" small color={C.red}
            onPress={() => confirm('Tüm sohbet geçmişi silinsin mi?', async () => { await db.wipeConversations(); await newSession(); })} />
        </View>
      </Panel>
    </ScrollView>
  );
}

function Item({ text, meta, onDelete }: { text: string; meta?: string; onDelete: () => void }) {
  return (
    <View style={styles.item}>
      <View style={{ flex: 1 }}>
        <Text style={styles.itemText}>{text}</Text>
        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      </View>
      <Pressable onPress={onDelete} hitSlop={10}><Text style={styles.del}>✕</Text></Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 14, paddingBottom: 40 },
  h: { fontFamily: MONO, color: C.cyan, fontSize: 16, letterSpacing: 4, fontWeight: '700', marginBottom: 10 },
  dim: { fontFamily: MONO, color: C.textDim, fontSize: 11 },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  input: { flex: 1, borderWidth: 1, borderColor: C.panelBorder, color: C.text, paddingHorizontal: 10, paddingVertical: 6 },
  item: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.cyanFaint },
  itemText: { color: C.text, fontSize: 14 },
  meta: { fontFamily: MONO, color: C.textDim, fontSize: 10, marginTop: 2 },
  del: { color: C.red, fontSize: 16, paddingHorizontal: 8 },
  btns: { flexDirection: 'row', gap: 8, marginTop: 10 },
});
