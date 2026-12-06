import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import { config } from '../config/index.js';

const { Pool, types } = pg;

// Normalize PostgreSQL numeric/int8/timestamp OIDs so query rows match cross-dialect JS types
types.setTypeParser(20, (val: string) => parseInt(val, 10)); // INT8 (e.g. COUNT(*))
types.setTypeParser(1700, (val: string) => parseFloat(val)); // NUMERIC / DECIMAL
types.setTypeParser(1114, (val: string) => new Date(val).toISOString()); // TIMESTAMP
types.setTypeParser(1184, (val: string) => new Date(val).toISOString()); // TIMESTAMPTZ

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface QueryResult<T = any> {
  rows: T[];
  changes?: number;
  lastInsertRowid?: number | bigint;
}

export interface RunResult {
  changes: number;
  lastInsertRowid: number | bigint;
}

export interface DbExecutor {
  execute(sql: string): Promise<void>;
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  queryOne<T = any>(sql: string, params?: any[]): Promise<T | null>;
  run(sql: string, params?: any[]): Promise<RunResult>;
}

/**
 * Translates SQLite-style `?` positional placeholders into PostgreSQL `$1, $2, ...`
 * while skipping single-quoted literals, double-quoted identifiers, and SQL comments.
 */
export function translateSqlForPostgres(sql: string): string {
  let out = '';
  let paramIndex = 1;
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-quoted string literal
    if (ch === "'") {
      out += ch;
      i++;
      while (i < sql.length) {
        out += sql[i];
        if (sql[i] === "'" && sql[i + 1] === "'") {
          out += sql[i + 1];
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Double-quoted identifier
    if (ch === '"') {
      out += ch;
      i++;
      while (i < sql.length) {
        out += sql[i];
        if (sql[i] === '"' && sql[i + 1] === '"') {
          out += sql[i + 1];
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    // Line comment --
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        out += sql[i];
        i++;
      }
      continue;
    }

    // Block comment /* ... */
    if (ch === '/' && next === '*') {
      out += '/*';
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) {
        out += sql[i];
        i++;
      }
      if (i < sql.length) {
        out += '*/';
        i += 2;
      }
      continue;
    }

    // Positional placeholder ?
    if (ch === '?') {
      out += `$${paramIndex++}`;
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

function sanitizeSqliteParams(params: any[]): any[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (p instanceof Date) return p.toISOString();
    return p;
  });
}

function sanitizePostgresParams(params: any[]): any[] {
  return params.map((p) => (p === undefined ? null : p));
}

class DatabaseManager implements DbExecutor {
  private provider: 'postgres' | 'sqlite';
  private sqliteDb: DatabaseSync | null = null;
  private pgPool: pg.Pool | null = null;
  private sqliteTxQueue: Promise<any> = Promise.resolve();

  constructor() {
    this.provider = config.db.provider === 'postgres' ? 'postgres' : 'sqlite';
    if (this.provider === 'postgres') {
      this.initPostgres();
    } else {
      this.initSqlite();
    }
  }

  private initSqlite(): void {
    try {
      const dbPath = config.db.sqlitePath;
      const dbDir = path.dirname(dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      this.sqliteDb = new DatabaseSync(dbPath);
      this.sqliteDb.exec('PRAGMA foreign_keys = ON;');
      this.sqliteDb.exec('PRAGMA journal_mode = WAL;');
    } catch (err) {
      console.error('[DB] Failed to initialize SQLite database:', err);
      throw err;
    }
  }

  private initPostgres(): void {
    try {
      const poolConfig: pg.PoolConfig = {
        connectionString: config.db.url,
        max: config.db.poolMax,
        idleTimeoutMillis: 30_000,
        connectionTimeoutMillis: 10_000,
      };

      if (config.db.cloudSqlInstance) {
        poolConfig.host = `/cloudsql/${config.db.cloudSqlInstance}`;
      }

      if (config.db.ssl) {
        poolConfig.ssl = { rejectUnauthorized: false };
      }

      this.pgPool = new Pool(poolConfig);
      this.pgPool.on('error', (err) => {
        console.error('[DB] Unexpected PostgreSQL pool error:', err);
      });
    } catch (err) {
      console.error('[DB] Failed to initialize PostgreSQL pool:', err);
      throw err;
    }
  }

  public getProvider(): 'postgres' | 'sqlite' {
    return this.provider;
  }

  public isPostgres(): boolean {
    return this.provider === 'postgres';
  }

  /**
   * Formats boolean parameters consistently for both PostgreSQL (boolean) and SQLite (1/0).
   */
  public bool(value: boolean): boolean | number {
    return this.isPostgres() ? Boolean(value) : value ? 1 : 0;
  }

  /**
   * Formats optional boolean parameters for COALESCE(?, col) updates.
   */
  public optBool(value: boolean | undefined): boolean | number | null {
    if (value === undefined || value === null) return null;
    return this.bool(value);
  }

  /**
   * Normalizes JSONB objects (PostgreSQL) or JSON strings (SQLite).
   */
  public parseJson<T>(value: unknown, fallback: T): T {
    if (value === null || value === undefined || value === '') return fallback;
    if (typeof value === 'string') {
      try {
        return JSON.parse(value) as T;
      } catch {
        return fallback;
      }
    }
    return value as T;
  }

  public async execute(sql: string): Promise<void> {
    if (this.provider === 'postgres') {
      if (!this.pgPool) throw new Error('[DB] PostgreSQL pool is not initialized');
      await this.pgPool.query(sql);
      return;
    }
    if (!this.sqliteDb) throw new Error('[DB] SQLite database is not initialized');
    this.sqliteDb.exec(sql);
  }

  public async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (this.provider === 'postgres') {
      if (!this.pgPool) throw new Error('[DB] PostgreSQL pool is not initialized');
      const pgSql = translateSqlForPostgres(sql);
      const res = await this.pgPool.query(pgSql, sanitizePostgresParams(params));
      return res.rows as T[];
    }
    if (!this.sqliteDb) throw new Error('[DB] SQLite database is not initialized');
    const stmt = this.sqliteDb.prepare(sql);
    return stmt.all(...sanitizeSqliteParams(params)) as T[];
  }

  public async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  public async run(sql: string, params: any[] = []): Promise<RunResult> {
    if (this.provider === 'postgres') {
      if (!this.pgPool) throw new Error('[DB] PostgreSQL pool is not initialized');
      const pgSql = translateSqlForPostgres(sql);
      const res = await this.pgPool.query(pgSql, sanitizePostgresParams(params));
      return {
        changes: res.rowCount ?? 0,
        lastInsertRowid: 0,
      };
    }
    if (!this.sqliteDb) throw new Error('[DB] SQLite database is not initialized');
    const stmt = this.sqliteDb.prepare(sql);
    const result = stmt.run(...sanitizeSqliteParams(params));
    return {
      changes: Number(result.changes),
      lastInsertRowid: result.lastInsertRowid,
    };
  }

  /**
   * Executes a callback inside an ACID database transaction.
   * Uses a dedicated PostgreSQL PoolClient (BEGIN/COMMIT/ROLLBACK) or serialized SQLite BEGIN IMMEDIATE.
   */
  public async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    if (this.provider === 'postgres') {
      if (!this.pgPool) throw new Error('[DB] PostgreSQL pool is not initialized');
      const client = await this.pgPool.connect();
      const txExecutor: DbExecutor = {
        execute: async (sql: string) => {
          await client.query(sql);
        },
        query: async <R = any>(sql: string, params: any[] = []): Promise<R[]> => {
          const res = await client.query(translateSqlForPostgres(sql), sanitizePostgresParams(params));
          return res.rows as R[];
        },
        queryOne: async <R = any>(sql: string, params: any[] = []): Promise<R | null> => {
          const res = await client.query(translateSqlForPostgres(sql), sanitizePostgresParams(params));
          return (res.rows[0] as R) ?? null;
        },
        run: async (sql: string, params: any[] = []): Promise<RunResult> => {
          const res = await client.query(translateSqlForPostgres(sql), sanitizePostgresParams(params));
          return {
            changes: res.rowCount ?? 0,
            lastInsertRowid: 0,
          };
        },
      };

      try {
        await client.query('BEGIN');
        const result = await fn(txExecutor);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    }

    // Serialize SQLite async transactions on the single local connection
    const runTx = async (): Promise<T> => {
      if (!this.sqliteDb) throw new Error('[DB] SQLite database is not initialized');
      const sqlite = this.sqliteDb;
      const txExecutor: DbExecutor = {
        execute: async (sql: string) => {
          sqlite.exec(sql);
        },
        query: async <R = any>(sql: string, params: any[] = []): Promise<R[]> => {
          const stmt = sqlite.prepare(sql);
          return stmt.all(...sanitizeSqliteParams(params)) as R[];
        },
        queryOne: async <R = any>(sql: string, params: any[] = []): Promise<R | null> => {
          const stmt = sqlite.prepare(sql);
          return ((stmt.get(...sanitizeSqliteParams(params)) as R) ?? null);
        },
        run: async (sql: string, params: any[] = []): Promise<RunResult> => {
          const stmt = sqlite.prepare(sql);
          const res = stmt.run(...sanitizeSqliteParams(params));
          return {
            changes: Number(res.changes),
            lastInsertRowid: res.lastInsertRowid,
          };
        },
      };

      sqlite.exec('BEGIN IMMEDIATE;');
      try {
        const result = await fn(txExecutor);
        sqlite.exec('COMMIT;');
        return result;
      } catch (err) {
        try {
          sqlite.exec('ROLLBACK;');
        } catch {
          // Ignore rollback error if transaction already closed
        }
        throw err;
      }
    };

    const next = this.sqliteTxQueue.then(runTx, runTx);
    this.sqliteTxQueue = next.catch(() => undefined);
    return next;
  }

  public async initializeSchema(): Promise<void> {
    const schemaFile = this.isPostgres() ? 'schema.sql' : 'sqlite-schema.sql';
    const schemaPath = path.resolve(__dirname, schemaFile);
    if (!fs.existsSync(schemaPath)) {
      throw new Error(`[DB] Schema file not found at ${schemaPath}`);
    }
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    await this.execute(schemaSql);
    await this.ensureUserVerificationColumns();
    await this.ensureMasterAdminBootstrap();
    console.log(`[DB] ${this.provider.toUpperCase()} schema initialized successfully.`);
  }

  private async ensureMasterAdminBootstrap(): Promise<void> {
    await this.run(
      `INSERT INTO roles (name, description, permissions)
       VALUES (?, ?, ?)
       ON CONFLICT (name) DO UPDATE SET
         description = EXCLUDED.description,
         permissions = EXCLUDED.permissions`,
      [
        'MASTER_ADMIN',
        'Root system authority with full access to create, modify, grant, and revoke Administrator accounts',
        JSON.stringify({ all: true, canManageAdmins: true }),
      ]
    );

    const existingMaster = await this.queryOne<{ id: string }>(
      'SELECT id FROM users WHERE email = ?',
      ['masteradmin@marco.gov']
    );

    if (!existingMaster) {
      const passwordHash = bcrypt.hashSync('Admin@123', 10);
      const now = new Date().toISOString();
      await this.run(
        `INSERT INTO users (
          id, email, password_hash, full_name, phone, role, organization_id,
          is_2fa_enabled, two_factor_secret, failed_login_attempts,
          is_active, is_verified, verification_status, verified_at, verified_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          'u-master-admin-001',
          'masteradmin@marco.gov',
          passwordHash,
          'MARCO Master Administrator',
          '+91-9800000000',
          'MASTER_ADMIN',
          null,
          this.bool(false),
          null,
          0,
          this.bool(true),
          this.bool(true),
          'VERIFIED',
          now,
          'system-bootstrap',
          now,
          now,
        ]
      );
    }

    // Ensure admin accounts do not stay stuck with legacy mandatory 2FA from prior boots
    await this.run(
      'UPDATE users SET is_2fa_enabled = ?, two_factor_secret = NULL WHERE email IN (?, ?)',
      [this.bool(false), 'admin@aegis.gov', 'masteradmin@marco.gov']
    );
  }

  private async ensureUserVerificationColumns(): Promise<void> {
    if (this.isPostgres()) {
      await this.execute(`
        ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT TRUE;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) DEFAULT 'VERIFIED';
        ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS verified_by VARCHAR(255);
      `);
      return;
    }

    const cols = await this.query<{ name: string }>('PRAGMA table_info(users)');
    const names = new Set(cols.map((c) => c.name));
    if (!names.has('is_verified')) {
      await this.execute('ALTER TABLE users ADD COLUMN is_verified INTEGER DEFAULT 1;');
    }
    if (!names.has('verification_status')) {
      await this.execute("ALTER TABLE users ADD COLUMN verification_status TEXT DEFAULT 'VERIFIED';");
    }
    if (!names.has('verified_at')) {
      await this.execute('ALTER TABLE users ADD COLUMN verified_at TEXT;');
    }
    if (!names.has('verified_by')) {
      await this.execute('ALTER TABLE users ADD COLUMN verified_by TEXT;');
    }
  }

  public async healthCheck(): Promise<boolean> {
    const row = await this.queryOne<{ ok: number }>('SELECT 1 as ok');
    return Boolean(row && Number(row.ok) === 1);
  }

  public async close(): Promise<void> {
    if (this.pgPool) {
      await this.pgPool.end();
      this.pgPool = null;
    }
    if (this.sqliteDb) {
      this.sqliteDb.close();
      this.sqliteDb = null;
    }
  }
}

export const db = new DatabaseManager();
