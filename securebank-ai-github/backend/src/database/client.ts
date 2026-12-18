import fs from 'node:fs';
import path from 'node:path';
import mysql, { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { env } from '../config/env.js';

export type SqlParam = string | number | boolean | null;

export interface ExecuteResult {
  insertId: number;
  affectedRows: number;
}

export interface TxAdapter {
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  execute(sql: string, params?: SqlParam[]): Promise<ExecuteResult>;
}

export interface DatabaseAdapter extends TxAdapter {
  getDriver(): 'mysql' | 'sqlite';
  transaction<T>(fn: (tx: TxAdapter) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function normalizeParams(params: SqlParam[] = []): SQLInputValue[] {
  return params.map((p) => {
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

class MySqlAdapter implements DatabaseAdapter {
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  getDriver(): 'mysql' {
    return 'mysql';
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const [rows] = await this.pool.execute<RowDataPacket[]>(sql, params);
    return rows as unknown as T[];
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<ExecuteResult> {
    const [res] = await this.pool.execute<ResultSetHeader>(sql, params);
    return {
      insertId: Number(res.insertId || 0),
      affectedRows: Number(res.affectedRows || 0),
    };
  }

  async transaction<T>(fn: (tx: TxAdapter) => Promise<T>): Promise<T> {
    const conn: PoolConnection = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const tx: TxAdapter = {
        query: async <R = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<R[]> => {
          const [rows] = await conn.execute<RowDataPacket[]>(sql, params);
          return rows as unknown as R[];
        },
        execute: async (sql: string, params: SqlParam[] = []): Promise<ExecuteResult> => {
          const [res] = await conn.execute<ResultSetHeader>(sql, params);
          return {
            insertId: Number(res.insertId || 0),
            affectedRows: Number(res.affectedRows || 0),
          };
        },
      };
      const result = await fn(tx);
      await conn.commit();
      return result;
    } catch (error) {
      await conn.rollback();
      throw error;
    } finally {
      conn.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class SqliteAdapter implements DatabaseAdapter {
  private db: DatabaseSync;

  constructor(dbPath: string) {
    const resolved = path.resolve(process.cwd(), dbPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    this.db = new DatabaseSync(resolved);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
  }

  getDriver(): 'sqlite' {
    return 'sqlite';
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const rows = stmt.all(...normalizeParams(params));
    return rows as unknown as T[];
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<ExecuteResult> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...normalizeParams(params));
    return {
      insertId: Number(res.lastInsertRowid || 0),
      affectedRows: Number(res.changes || 0),
    };
  }

  async transaction<T>(fn: (tx: TxAdapter) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE;');
    const tx: TxAdapter = {
      query: async <R = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<R[]> => {
        const cleanSql = sql.replace(/\s+FOR\s+UPDATE\b/gi, '');
        const stmt = this.db.prepare(cleanSql);
        return stmt.all(...normalizeParams(params)) as unknown as R[];
      },
      execute: async (sql: string, params: SqlParam[] = []): Promise<ExecuteResult> => {
        const stmt = this.db.prepare(sql);
        const res = stmt.run(...normalizeParams(params));
        return {
          insertId: Number(res.lastInsertRowid || 0),
          affectedRows: Number(res.changes || 0),
        };
      },
    };
    try {
      const result = await fn(tx);
      this.db.exec('COMMIT;');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

let adapterInstance: DatabaseAdapter | null = null;

async function tryConnectMySql(): Promise<MySqlAdapter | null> {
  try {
    const bootstrapConn = await mysql.createConnection({
      host: env.dbHost,
      port: env.dbPort,
      user: env.dbUser,
      password: env.dbPassword,
      connectTimeout: 2000,
    });
    await bootstrapConn.execute(
      `CREATE DATABASE IF NOT EXISTS \`${env.dbName.replace(/[^a-zA-Z0-9_]/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await bootstrapConn.end();

    const pool = mysql.createPool({
      host: env.dbHost,
      port: env.dbPort,
      user: env.dbUser,
      password: env.dbPassword,
      database: env.dbName,
      waitForConnections: true,
      connectionLimit: 10,
      queueLimit: 0,
      decimalNumbers: true,
    });
    await pool.query('SELECT 1');
    return new MySqlAdapter(pool);
  } catch {
    return null;
  }
}

export async function getDb(): Promise<DatabaseAdapter> {
  if (adapterInstance) return adapterInstance;

  if (env.dbDriver === 'mysql') {
    const mysqlAdapter = await tryConnectMySql();
    if (!mysqlAdapter) {
      throw new Error(`Unable to connect to MySQL at ${env.dbHost}:${env.dbPort}`);
    }
    adapterInstance = mysqlAdapter;
    console.log(`[DB] Connected to MySQL (${env.dbHost}:${env.dbPort}/${env.dbName})`);
    return adapterInstance;
  }

  if (env.dbDriver === 'auto') {
    const mysqlAdapter = await tryConnectMySql();
    if (mysqlAdapter) {
      adapterInstance = mysqlAdapter;
      console.log(`[DB] Connected to MySQL (${env.dbHost}:${env.dbPort}/${env.dbName})`);
      return adapterInstance;
    }
    console.warn('[DB] MySQL not reachable locally; using embedded SQLite database with parameterized statements.');
  }

  adapterInstance = new SqliteAdapter(env.sqlitePath);
  console.log(`[DB] Connected to SQLite (${path.resolve(process.cwd(), env.sqlitePath)})`);
  return adapterInstance;
}

export async function resetDbForTest(sqlitePath?: string): Promise<DatabaseAdapter> {
  if (adapterInstance) {
    await adapterInstance.close();
    adapterInstance = null;
  }
  if (sqlitePath) {
    adapterInstance = new SqliteAdapter(sqlitePath);
    return adapterInstance;
  }
  return getDb();
}
