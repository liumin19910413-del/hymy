import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";

import Database from "better-sqlite3";

export type SessionPayload = {
  account: string;
  token?: string;
  accessToken?: string;
  sessionToken?: string;
  salonId?: string | number;
  brandId?: string | number;
  zoneId?: string | number;
  createdAt: number;
  expiresAt: number;
};

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function createSessionStore(databasePath: string, ttlMs: number) {
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const database = new Database(databasePath);
  database.pragma("journal_mode = WAL");
  database.pragma("busy_timeout = 5000");
  database.exec(`
    CREATE TABLE IF NOT EXISTS app_sessions (
      id_hash TEXT PRIMARY KEY,
      payload_json TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS app_sessions_expires_idx ON app_sessions(expires_at);
  `);

  const insert = database.prepare(`
    INSERT INTO app_sessions (id_hash, payload_json, expires_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const select = database.prepare(
    "SELECT payload_json, expires_at FROM app_sessions WHERE id_hash = ? LIMIT 1"
  );
  const touch = database.prepare(
    "UPDATE app_sessions SET payload_json = ?, expires_at = ?, updated_at = ? WHERE id_hash = ?"
  );
  const remove = database.prepare("DELETE FROM app_sessions WHERE id_hash = ?");
  const prune = database.prepare("DELETE FROM app_sessions WHERE expires_at <= ?");

  function create(payload: Omit<SessionPayload, "createdAt" | "expiresAt">) {
    const id = randomBytes(32).toString("hex");
    const now = Date.now();
    const session: SessionPayload = {
      ...payload,
      createdAt: now,
      expiresAt: now + ttlMs
    };
    insert.run(digest(id), JSON.stringify(session), session.expiresAt, now, now);
    return { id, session };
  }

  function get(id: string): SessionPayload | null {
    if (!id) return null;
    const row = select.get(digest(id)) as { payload_json: string; expires_at: number } | undefined;
    if (!row) return null;
    const now = Date.now();
    if (row.expires_at <= now) {
      remove.run(digest(id));
      return null;
    }
    try {
      const session = JSON.parse(row.payload_json) as SessionPayload;
      session.expiresAt = now + ttlMs;
      touch.run(JSON.stringify(session), session.expiresAt, now, digest(id));
      return session;
    } catch {
      remove.run(digest(id));
      return null;
    }
  }

  function destroy(id: string) {
    if (id) remove.run(digest(id));
  }

  prune.run(Date.now());

  return {
    create,
    get,
    destroy,
    prune: () => prune.run(Date.now()),
    close: () => database.close()
  };
}
