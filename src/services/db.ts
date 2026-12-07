/**
 * SQLite kalıcı hafıza: konuşmalar, kullanıcı bilgileri (facts), notlar,
 * hatırlatıcılar ve ayarlar. Tüm veri cihazda kalır.
 */
import * as SQLite from 'expo-sqlite';
import type { ChatMessage } from '../core/prompt';
import { foldTr } from '../core/turkish';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

const MIGRATIONS: string[] = [
  `
  CREATE TABLE IF NOT EXISTS conversations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);
  CREATE TABLE IF NOT EXISTS facts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    content TEXT NOT NULL UNIQUE,
    folded TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    content TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reminders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    text TEXT NOT NULL,
    at INTEGER NOT NULL,
    notification_id TEXT,
    done INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
];

export function db(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const d = await SQLite.openDatabaseAsync('jarvis.db');
      await d.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
      const row = await d.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      let v = row?.user_version ?? 0;
      while (v < MIGRATIONS.length) {
        await d.withTransactionAsync(async () => {
          await d.execAsync(MIGRATIONS[v]);
        });
        v += 1;
        await d.execAsync(`PRAGMA user_version = ${v}`);
      }
      return d;
    })();
  }
  return dbPromise;
}

// ---------- Konuşmalar ----------
export async function currentConversation(): Promise<number> {
  const d = await db();
  const last = await d.getFirstAsync<{ id: number; created_at: number }>(
    'SELECT id, created_at FROM conversations ORDER BY id DESC LIMIT 1',
  );
  // 6 saatten eskiyse yeni oturum aç (bağlamı temiz tutar; eski mesajlar silinmez)
  if (last && Date.now() - last.created_at < 6 * 3600 * 1000) return last.id;
  return newConversation();
}

export async function newConversation(): Promise<number> {
  const d = await db();
  const r = await d.runAsync('INSERT INTO conversations (title, created_at) VALUES (?, ?)', 'Oturum', Date.now());
  return r.lastInsertRowId;
}

export async function addMessage(conversationId: number, role: ChatMessage['role'], content: string): Promise<void> {
  const d = await db();
  await d.runAsync(
    'INSERT INTO messages (conversation_id, role, content, created_at) VALUES (?, ?, ?, ?)',
    conversationId, role, content, Date.now(),
  );
}

export async function recentMessages(conversationId: number, limit = 30): Promise<ChatMessage[]> {
  const d = await db();
  const rows = await d.getAllAsync<{ role: ChatMessage['role']; content: string }>(
    'SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT ?',
    conversationId, limit,
  );
  return rows.reverse();
}

export async function messageCount(): Promise<number> {
  const d = await db();
  const r = await d.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM messages');
  return r?.n ?? 0;
}

// ---------- Kullanıcı bilgileri (uzun süreli hafıza) ----------
export async function saveFact(content: string): Promise<void> {
  const d = await db();
  await d.runAsync(
    'INSERT OR IGNORE INTO facts (content, folded, created_at) VALUES (?, ?, ?)',
    content.trim(), foldTr(content), Date.now(),
  );
}

export async function listFacts(limit = 50): Promise<{ id: number; content: string }[]> {
  const d = await db();
  return d.getAllAsync('SELECT id, content FROM facts ORDER BY id DESC LIMIT ?', limit);
}

export async function deleteFact(id: number): Promise<void> {
  const d = await db();
  await d.runAsync('DELETE FROM facts WHERE id = ?', id);
}

/** İstemle ilgili bilgileri getirir: anahtar kelime eşleşenler + en yeniler */
export async function relevantFacts(query: string, max = 12): Promise<string[]> {
  const d = await db();
  const words = Array.from(new Set(foldTr(query).split(/[^a-z0-9]+/).filter((w) => w.length >= 4))).slice(0, 6);
  const matched: string[] = [];
  for (const w of words) {
    const rows = await d.getAllAsync<{ content: string }>(
      'SELECT content FROM facts WHERE folded LIKE ? ORDER BY id DESC LIMIT 4', `%${w.slice(0, 5)}%`,
    );
    rows.forEach((r) => matched.push(r.content));
  }
  const recent = await d.getAllAsync<{ content: string }>('SELECT content FROM facts ORDER BY id DESC LIMIT ?', max);
  return Array.from(new Set([...matched, ...recent.map((r) => r.content)])).slice(0, max);
}

// ---------- Notlar ----------
export interface Note { id: number; content: string; created_at: number }

export async function addNote(content: string): Promise<number> {
  const d = await db();
  const r = await d.runAsync('INSERT INTO notes (content, created_at) VALUES (?, ?)', content, Date.now());
  return r.lastInsertRowId;
}

export async function listNotes(limit = 100): Promise<Note[]> {
  const d = await db();
  return d.getAllAsync<Note>('SELECT id, content, created_at FROM notes ORDER BY id DESC LIMIT ?', limit);
}

export async function deleteNote(id: number): Promise<void> {
  const d = await db();
  await d.runAsync('DELETE FROM notes WHERE id = ?', id);
}

// ---------- Hatırlatıcılar ----------
export interface Reminder { id: number; text: string; at: number; notification_id: string | null; done: number }

export async function addReminder(text: string, at: number, notificationId: string | null): Promise<number> {
  const d = await db();
  const r = await d.runAsync(
    'INSERT INTO reminders (text, at, notification_id) VALUES (?, ?, ?)', text, at, notificationId,
  );
  return r.lastInsertRowId;
}

export async function upcomingReminders(): Promise<Reminder[]> {
  const d = await db();
  return d.getAllAsync<Reminder>('SELECT * FROM reminders WHERE at > ? AND done = 0 ORDER BY at ASC', Date.now());
}

export async function deleteReminder(id: number): Promise<Reminder | null> {
  const d = await db();
  const r = await d.getFirstAsync<Reminder>('SELECT * FROM reminders WHERE id = ?', id);
  await d.runAsync('DELETE FROM reminders WHERE id = ?', id);
  return r ?? null;
}

// ---------- Ayarlar ----------
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const d = await db();
  const r = await d.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  if (!r) return fallback;
  try { return JSON.parse(r.value) as T; } catch { return fallback; }
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  const d = await db();
  await d.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, JSON.stringify(value),
  );
}

export async function wipeConversations(): Promise<void> {
  const d = await db();
  await d.execAsync('DELETE FROM messages; DELETE FROM conversations;');
}
