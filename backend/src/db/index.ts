import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface QueryResult<T = any> {
  rows: T[];
  changes?: number;
  lastInsertRowid?: number | bigint;
}

class DatabaseManager {
  private sqliteDb: DatabaseSync | null = null;
  private isInitialized = false;

  constructor() {
    this.initSqlite();
  }

  private initSqlite() {
    try {
      const dbPath = config.db.sqlitePath;
      const dbDir = path.dirname(dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      this.sqliteDb = new DatabaseSync(dbPath);
      // Enable foreign keys and WAL mode for high concurrent throughput
      this.sqliteDb.exec('PRAGMA foreign_keys = ON;');
      this.sqliteDb.exec('PRAGMA journal_mode = WAL;');
      this.isInitialized = true;
    } catch (err) {
      console.error('[DB] Failed to initialize SQLite database:', err);
      throw err;
    }
  }

  public getRawDb(): DatabaseSync {
    if (!this.sqliteDb) {
      throw new Error('[DB] Database is not initialized');
    }
    return this.sqliteDb;
  }

  public execute(sql: string): void {
    if (!this.sqliteDb) throw new Error('[DB] Database is not initialized');
    this.sqliteDb.exec(sql);
  }

  public query<T = any>(sql: string, params: any[] = []): T[] {
    if (!this.sqliteDb) throw new Error('[DB] Database is not initialized');
    const stmt = this.sqliteDb.prepare(sql);
    return stmt.all(...params) as T[];
  }

  public queryOne<T = any>(sql: string, params: any[] = []): T | null {
    if (!this.sqliteDb) throw new Error('[DB] Database is not initialized');
    const stmt = this.sqliteDb.prepare(sql);
    const result = stmt.get(...params);
    return (result as T) || null;
  }

  public run(sql: string, params: any[] = []): { changes: number; lastInsertRowid: number | bigint } {
    if (!this.sqliteDb) throw new Error('[DB] Database is not initialized');
    const stmt = this.sqliteDb.prepare(sql);
    const result = stmt.run(...params);
    return {
      changes: Number(result.changes),
      lastInsertRowid: result.lastInsertRowid,
    };
  }

  public initializeSchema(): void {
    const schemaPath = path.resolve(__dirname, 'sqlite-schema.sql');
    if (!fs.existsSync(schemaPath)) {
      throw new Error(`[DB] Schema file not found at ${schemaPath}`);
    }
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    this.execute(schemaSql);
    console.log('[DB] Schema initialized successfully.');
  }

  public close(): void {
    if (this.sqliteDb) {
      this.sqliteDb.close();
      this.sqliteDb = null;
      this.isInitialized = false;
    }
  }
}

export const db = new DatabaseManager();

