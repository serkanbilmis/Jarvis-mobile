/** SQLite tabanlı kalıcı hafıza: konuşmalar, notlar, hatırlatıcılar, kullanıcı bilgileri, ayarlar. */
import * as SQLite from 'expo-sqlite';
import { fold } from '../core/turkishText';

export interface MessageRow {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: number;
}
export interface NoteRow {
  id: number;
  text: string;
  created_at: number;
}
export interface ReminderRow {
  id: number;
  text: string;
  at: number;
  notification_id: string | null;
  done: number;
}
export interface MemoryRow {
  id: number;
  fact: string;
  created_at: number;
}

let db: SQLite.SQLiteDatabase | null = null;

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS messages (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     role TEXT NOT NULL,
     content TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
   CREATE TABLE IF NOT EXISTS notes (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     text TEXT NOT NULL,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS reminders (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     text TEXT NOT NULL,
     at INTEGER NOT NULL,
     notification_id TEXT,
     done INTEGER NOT NULL DEFAULT 0
   );
   CREATE TABLE IF NOT EXISTS memories (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     fact TEXT NOT NULL UNIQUE,
     created_at INTEGER NOT NULL
   );
   CREATE TABLE IF NOT EXISTS settings (
     key TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );`,
];

export async function openDb(): Promise<SQLite.SQLiteDatabase> {
  if (db) return db;
  const conn = await SQLite.openDatabaseAsync('jarvis.db');
  await conn.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = await conn.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  for (let v = version; v < MIGRATIONS.length; v++) {
    await conn.withTransactionAsync(async () => {
      await conn.execAsync(MIGRATIONS[v]);
      await conn.execAsync(`PRAGMA user_version = ${v + 1}`);
    });
  }
  db = conn;
  return conn;
}

function d(): SQLite.SQLiteDatabase {
  if (!db) throw new Error('Veritabanı açılmadı');
  return db;
}

// --- Mesajlar
export async function addMessage(role: 'user' | 'assistant', content: string): Promise<void> {
  await d().runAsync('INSERT INTO messages (role, content, created_at) VALUES (?, ?, ?)', role, content, Date.now());
}

export async function recentMessages(limit = 40): Promise<MessageRow[]> {
  const rows = await d().getAllAsync<MessageRow>('SELECT * FROM messages ORDER BY id DESC LIMIT ?', limit);
  return rows.reverse();
}

export async function clearMessages(): Promise<void> {
  await d().runAsync('DELETE FROM messages');
}

/** 5000 mesajdan eskileri sil (veritabanı şişmesin). */
export async function pruneMessages(keep = 5000): Promise<void> {
  await d().runAsync('DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY id DESC LIMIT ?)', keep);
}

// --- Notlar
export async function addNote(text: string): Promise<number> {
  const r = await d().runAsync('INSERT INTO notes (text, created_at) VALUES (?, ?)', text, Date.now());
  return r.lastInsertRowId;
}
export async function listNotes(): Promise<NoteRow[]> {
  return d().getAllAsync<NoteRow>('SELECT * FROM notes ORDER BY id DESC');
}
export async function deleteNote(id: number): Promise<void> {
  await d().runAsync('DELETE FROM notes WHERE id = ?', id);
}

// --- Hatırlatıcılar
export async function addReminder(text: string, at: number, notificationId: string | null): Promise<number> {
  const r = await d().runAsync(
    'INSERT INTO reminders (text, at, notification_id) VALUES (?, ?, ?)',
    text,
    at,
    notificationId,
  );
  return r.lastInsertRowId;
}
export async function upcomingReminders(): Promise<ReminderRow[]> {
  return d().getAllAsync<ReminderRow>('SELECT * FROM reminders WHERE at > ? AND done = 0 ORDER BY at', Date.now());
}
export async function allReminders(): Promise<ReminderRow[]> {
  return d().getAllAsync<ReminderRow>('SELECT * FROM reminders ORDER BY at DESC LIMIT 100');
}
export async function deleteReminder(id: number): Promise<ReminderRow | null> {
  const row = await d().getFirstAsync<ReminderRow>('SELECT * FROM reminders WHERE id = ?', id);
  await d().runAsync('DELETE FROM reminders WHERE id = ?', id);
  return row ?? null;
}

// --- Kalıcı hafıza (kullanıcı bilgileri)
export async function addMemory(fact: string): Promise<void> {
  await d().runAsync('INSERT OR IGNORE INTO memories (fact, created_at) VALUES (?, ?)', fact, Date.now());
}
export async function listMemories(): Promise<MemoryRow[]> {
  return d().getAllAsync<MemoryRow>('SELECT * FROM memories ORDER BY id DESC');
}
export async function deleteMemory(id: number): Promise<void> {
  await d().runAsync('DELETE FROM memories WHERE id = ?', id);
}

/** Soru ile kelime örtüşmesine göre en ilgili hafıza kayıtlarını + en yenileri döndürür. */
export async function relevantMemories(query: string, max = 10): Promise<string[]> {
  const all = await listMemories();
  if (all.length <= max) return all.map((m) => m.fact);
  const q = new Set(query.split(/\s+/).map(fold).filter((w) => w.length >= 3));
  const scored = all.map((m, i) => {
    const words = m.fact.split(/\s+/).map(fold);
    const overlap = words.filter((w) => [...q].some((x) => w.startsWith(x.slice(0, 5)))).length;
    return { m, s: overlap * 10 + Math.max(0, 5 - i) };
  });
  return scored
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map((x) => x.m.fact);
}

// --- Ayarlar
export async function getSetting(key: string): Promise<string | null> {
  const r = await d().getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return r?.value ?? null;
}
export async function setSetting(key: string, value: string): Promise<void> {
  await d().runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
}
