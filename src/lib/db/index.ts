import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { ensureSchema } from './schema';

type SqliteModule = typeof import('node:sqlite');

interface DbState {
  db: DatabaseSync | null;
  dbPath: string | null;
}

const globalForDb = globalThis as typeof globalThis & {
  __scrumLinxDbState?: DbState;
};

function getDbState(): DbState {
  if (!globalForDb.__scrumLinxDbState) {
    globalForDb.__scrumLinxDbState = { db: null, dbPath: null };
  }
  return globalForDb.__scrumLinxDbState;
}

function loadSqliteModule(): SqliteModule {
  const mod = process.getBuiltinModule('node:sqlite');
  if (!mod || !mod.DatabaseSync) {
    throw new Error(
      'Builtin module "node:sqlite" is unavailable. Node.js >= 22.5 is required.'
    );
  }
  return mod;
}

export function resolveDatabasePath(overridePath?: string): string {
  if (overridePath && overridePath.trim().length > 0) {
    return overridePath.trim();
  }
  const envPath = process.env.DATABASE_PATH;
  if (envPath && envPath.trim().length > 0) {
    return envPath.trim();
  }
  return path.join(process.cwd(), 'data', 'scrum-linx.db');
}

function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') {
    const parentDir = path.dirname(dbPath);
    fs.mkdirSync(parentDir, { recursive: true });
  }

  const { DatabaseSync } = loadSqliteModule();
  const db = new DatabaseSync(dbPath);

  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA busy_timeout = 5000;');
  }
  db.exec('PRAGMA foreign_keys = ON;');

  ensureSchema(db);
  return db;
}

/**
 * Converts a null-prototype SQLite row object returned by node:sqlite into a plain JS object.
 */
export function toPlain<T extends Record<string, unknown>>(row: unknown): T {
  return Object.assign({}, row as Record<string, unknown>) as T;
}

export function toPlainOrNull<T extends Record<string, unknown>>(
  row: unknown
): T | null {
  if (!row || typeof row !== 'object') {
    return null;
  }
  return toPlain<T>(row);
}

export function toPlainList<T extends Record<string, unknown>>(
  rows: unknown[]
): T[] {
  return rows.map((row) => toPlain<T>(row));
}

export function getDb(): DatabaseSync {
  const state = getDbState();
  const targetPath = resolveDatabasePath();

  if (state.db && state.dbPath === targetPath) {
    return state.db;
  }

  if (state.db) {
    try {
      state.db.close();
    } catch {
      // Ignore close errors when rotating database handles
    }
    state.db = null;
    state.dbPath = null;
  }

  const db = openDatabase(targetPath);
  state.db = db;
  state.dbPath = targetPath;
  return db;
}

export function closeDb(): void {
  const state = getDbState();
  if (state.db) {
    try {
      state.db.close();
    } finally {
      state.db = null;
      state.dbPath = null;
    }
  }
}

export function resetDbForTests(dbPath?: string): DatabaseSync {
  closeDb();
  const resolved = dbPath ?? ':memory:';
  process.env.DATABASE_PATH = resolved;
  const state = getDbState();
  const db = openDatabase(resolved);
  state.db = db;
  state.dbPath = resolved;
  return db;
}
