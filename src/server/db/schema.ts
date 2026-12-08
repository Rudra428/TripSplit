import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;

export function getDbPath(): string {
  const configured = process.env.DATABASE_PATH?.trim();
  if (configured) {
    return path.resolve(process.cwd(), configured);
  }
  return path.resolve(process.cwd(), 'data', 'tripsplit.db');
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  initializeSchema(db);
  dbInstance = db;
  return db;
}

export function resetDbInstance(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
  }
}

export function initializeSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      join_code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      base_currency TEXT NOT NULL DEFAULT 'INR',
      status TEXT NOT NULL DEFAULT 'active',
      version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      closed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS members (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      left_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      avatar_color TEXT NOT NULL,
      upi_id TEXT
    );

    CREATE TABLE IF NOT EXISTS stops (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      order_index INTEGER NOT NULL,
      name TEXT NOT NULL,
      stop_type TEXT NOT NULL DEFAULT 'stop',
      arrival_at TEXT,
      departure_at TEXT,
      duration_minutes INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      lat REAL,
      lng REAL,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS legs (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      from_stop_id TEXT NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
      to_stop_id TEXT NOT NULL REFERENCES stops(id) ON DELETE CASCADE,
      travel_mode TEXT NOT NULL DEFAULT 'car',
      estimated_minutes INTEGER,
      distance_km REAL,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      stop_id TEXT REFERENCES stops(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      category TEXT NOT NULL,
      expense_date TEXT NOT NULL,
      paid_by_member_id TEXT NOT NULL REFERENCES members(id),
      split_type TEXT NOT NULL,
      is_fixed_upfront INTEGER NOT NULL DEFAULT 0,
      admin_override_applied INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_by_member_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS expense_splits (
      expense_id TEXT NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
      member_id TEXT NOT NULL REFERENCES members(id),
      amount_minor INTEGER NOT NULL,
      PRIMARY KEY (expense_id, member_id)
    );

    CREATE TABLE IF NOT EXISTS settlement_payments (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      from_member_id TEXT NOT NULL,
      to_member_id TEXT NOT NULL,
      amount_minor INTEGER NOT NULL,
      is_paid INTEGER NOT NULL DEFAULT 0,
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      actor_name TEXT NOT NULL,
      action_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_members_trip ON members(trip_id);
    CREATE INDEX IF NOT EXISTS idx_stops_trip ON stops(trip_id, order_index);
    CREATE INDEX IF NOT EXISTS idx_legs_trip ON legs(trip_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_trip ON expenses(trip_id, expense_date);
    CREATE INDEX IF NOT EXISTS idx_activities_trip ON activities(trip_id, created_at);
  `);

  // Safe lightweight migration for existing DBs adding stop_id on expenses
  const expCols = db.prepare('PRAGMA table_info(expenses)').all() as Array<{
    name: string;
  }>;
  if (!expCols.some((c) => c.name === 'stop_id')) {
    db.exec(
      'ALTER TABLE expenses ADD COLUMN stop_id TEXT REFERENCES stops(id) ON DELETE SET NULL'
    );
  }
}

export function runInTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback errors
    }
    throw error;
  }
}
