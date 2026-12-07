/** Hafıza ekranı: notlar, hatırlatıcılar, kalıcı kullanıcı bilgileri (SQLite). */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Panel, styles as hs } from '../components/Hud';
import * as db from '../../services/db';
import { cancelReminder } from '../../services/actions';
import { formatWhenTr } from '../../core/prompt';
import { useStore } from '../../state/store';
import { C, FONT } from '../theme';

export default function MemoryScreen() {
  const [notes, setNotes] = useState<db.NoteRow[]>([]);
  const [reminders, setReminders] = useState<db.ReminderRow[]>([]);
  const [memories, setMemories] = useState<db.MemoryRow[]>([]);
  const [newFact, setNewFact] = useState('');
  const messageCount = useStore((s) => s.messages.length);

  const reload = useCallback(async () => {
    const [n, r, m] = await Promise.all([db.listNotes(), db.allReminders(), db.listMemories()]);
    setNotes(n);
    setReminders(r);
    setMemories(m);
  }, []);

  // Sohbette yeni not/hatırlatıcı eklendiğinde yenile
  useEffect(() => {
    void reload();
  }, [reload, messageCount]);

  const now = new Date();

  return (
    <ScrollView contentContainerStyle={{ padding: 14 }} keyboardShouldPersistTaps="handled">
      <Panel title={`HATIRLATICILAR · ${reminders.filter((r) => r.at > now.getTime()).length}`}>
        {reminders.length === 0 ? <Text style={hs.dim}>"Yarın 9'da toplantıyı hatırlat" deyin.</Text> : null}
        {reminders.map((r) => {
          const past = r.at <= now.getTime();
          return (
            <Item
              key={r.id}
              title={r.text}
              meta={formatWhenTr(new Date(r.at), now).toUpperCase() + (past ? ' · GEÇTİ' : '')}
              dim={past}
              onDelete={async () => {
                await cancelReminder(r.id);
                void reload();
              }}
            />
          );
        })}
      </Panel>

      <Panel title={`NOTLAR · ${notes.length}`}>
        {notes.length === 0 ? <Text style={hs.dim}>"Not al: süt al" deyin.</Text> : null}
        {notes.map((n) => (
          <Item
            key={n.id}
            title={n.text}
            meta={new Date(n.created_at).toLocaleString('tr-TR')}
            onDelete={async () => {
              await db.deleteNote(n.id);
              void reload();
            }}
          />
        ))}
      </Panel>

      <Panel title={`KALICI HAFIZA · ${memories.length}`}>
        <Text style={[hs.dim, { marginBottom: 8 }]}>JARVIS bu bilgileri her konuşmada hatırlar.</Text>
        <View style={st.addRow}>
          <TextInput
            value={newFact}
            onChangeText={setNewFact}
            placeholder="Örn. Adım Deniz, kahveyi şekersiz içerim"
            placeholderTextColor={C.textDim}
            style={st.input}
          />
          <Pressable
            style={st.addBtn}
            onPress={async () => {
              if (!newFact.trim()) return;
              await db.addMemory(newFact.trim());
              setNewFact('');
              void reload();
            }}
          >
            <Text style={st.addText}>EKLE</Text>
          </Pressable>
        </View>
        {memories.map((m) => (
          <Item
            key={m.id}
            title={m.fact}
            onDelete={async () => {
              await db.deleteMemory(m.id);
              void reload();
            }}
          />
        ))}
      </Panel>
    </ScrollView>
  );
}

function Item({ title, meta, dim, onDelete }: { title: string; meta?: string; dim?: boolean; onDelete: () => void }) {
  return (
    <View style={[st.item, dim && { opacity: 0.45 }]}>
      <View style={{ flex: 1 }}>
        <Text style={[hs.text, { fontSize: 14 }]}>{title}</Text>
        {meta ? <Text style={[hs.dim, { fontSize: 10, marginTop: 2 }]}>{meta}</Text> : null}
      </View>
      <Pressable onPress={onDelete} hitSlop={10}>
        <Text style={st.del}>✕</Text>
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.panelBorder,
    gap: 10,
  },
  del: { color: C.red, fontSize: 16, paddingHorizontal: 4 },
  addRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  input: { flex: 1, borderWidth: 1, borderColor: C.panelBorder, color: C.text, paddingHorizontal: 10, paddingVertical: 8 },
  addBtn: { borderWidth: 1, borderColor: C.cyan, paddingHorizontal: 12, justifyContent: 'center' },
  addText: { color: C.cyan, fontFamily: FONT, fontSize: 11, letterSpacing: 2 },
});
