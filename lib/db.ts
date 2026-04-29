import Database from "better-sqlite3";
import type { Database as DB } from "better-sqlite3";
import path from "path";
import fs from "fs";
import bcrypt from "bcryptjs";

export type ViewKey = "table" | "by_source" | "by_category" | "timeline";
export const ALL_VIEWS: ViewKey[] = ["table", "by_source", "by_category", "timeline"];

export interface User {
  id: number;
  username: string;
  role: "admin" | "user";
  allowed_views: ViewKey[];
}

interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  role: "admin" | "user";
  allowed_views: string;
}

let _db: DB | null = null;

function getDb(): DB {
  if (_db) return _db;
  const DATA_DIR = path.join(process.cwd(), "data");
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new Database(path.join(DATA_DIR, "app.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      allowed_views TEXT NOT NULL DEFAULT '[]',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const adminUser = process.env.ADMIN_USERNAME || "admin";
  const adminPass = process.env.ADMIN_PASSWORD || "admin123";
  const hash = bcrypt.hashSync(adminPass, 10);
  db.prepare(
    "INSERT OR IGNORE INTO users (username, password_hash, role, allowed_views) VALUES (?, ?, 'admin', ?)"
  ).run(adminUser, hash, JSON.stringify(ALL_VIEWS));
  db.prepare("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)").run("sheet_url", "");

  _db = db;
  return db;
}

function rowToUser(row: UserRow): User {
  return {
    id: row.id,
    username: row.username,
    role: row.role,
    allowed_views: JSON.parse(row.allowed_views) as ViewKey[],
  };
}

export function findUserByUsername(username: string): UserRow | undefined {
  return getDb().prepare("SELECT * FROM users WHERE username = ?").get(username) as
    | UserRow
    | undefined;
}

export function findUserById(id: number): User | undefined {
  const row = getDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
  return row ? rowToUser(row) : undefined;
}

export function listUsers(): User[] {
  const rows = getDb().prepare("SELECT * FROM users ORDER BY id ASC").all() as UserRow[];
  return rows.map(rowToUser);
}

export function createUser(
  username: string,
  password: string,
  role: "admin" | "user",
  allowedViews: ViewKey[]
): User {
  const hash = bcrypt.hashSync(password, 10);
  const result = getDb()
    .prepare(
      "INSERT INTO users (username, password_hash, role, allowed_views) VALUES (?, ?, ?, ?)"
    )
    .run(username, hash, role, JSON.stringify(allowedViews));
  return findUserById(result.lastInsertRowid as number)!;
}

export function updateUser(
  id: number,
  data: { password?: string; role?: "admin" | "user"; allowedViews?: ViewKey[] }
): User | undefined {
  const updates: string[] = [];
  const values: (string | number)[] = [];
  if (data.password) {
    updates.push("password_hash = ?");
    values.push(bcrypt.hashSync(data.password, 10));
  }
  if (data.role) {
    updates.push("role = ?");
    values.push(data.role);
  }
  if (data.allowedViews) {
    updates.push("allowed_views = ?");
    values.push(JSON.stringify(data.allowedViews));
  }
  if (updates.length === 0) return findUserById(id);
  values.push(id);
  getDb().prepare(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  return findUserById(id);
}

export function deleteUser(id: number): void {
  getDb().prepare("DELETE FROM users WHERE id = ?").run(id);
}

export function verifyPassword(username: string, password: string): User | null {
  const row = findUserByUsername(username);
  if (!row) return null;
  if (!bcrypt.compareSync(password, row.password_hash)) return null;
  return rowToUser(row);
}

export function createSession(userId: number, token: string, ttlMs: number): void {
  const expires = Date.now() + ttlMs;
  getDb()
    .prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)")
    .run(token, userId, expires);
}

export function getSessionUser(token: string): User | null {
  const row = getDb()
    .prepare("SELECT user_id, expires_at FROM sessions WHERE token = ?")
    .get(token) as { user_id: number; expires_at: number } | undefined;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    getDb().prepare("DELETE FROM sessions WHERE token = ?").run(token);
    return null;
  }
  return findUserById(row.user_id) || null;
}

export function deleteSession(token: string): void {
  getDb().prepare("DELETE FROM sessions WHERE token = ?").run(token);
}

export function getSetting(key: string): string {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? "";
}

export function setSetting(key: string, value: string): void {
  getDb()
    .prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
    .run(key, value);
}
