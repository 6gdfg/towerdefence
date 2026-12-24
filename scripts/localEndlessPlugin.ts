import { PGlite } from '@electric-sql/pglite';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Plugin } from 'vite';
import { DATABASE_MIGRATIONS } from '../api/_migrations';
import { issueToken } from '../api/_auth';
import type { SqlClient } from '../api/_db';
import { ENDLESS_SAVE_MAX_BYTES } from '../shared/endlessSave';

const LOCAL_PLAYER_ID = 'local-endless-playtest';
const VIRTUAL_DB = '\0td-local-endless-db';
const ACTIONS = new Set(['getEndlessSave', 'startEndlessRun', 'saveEndlessRun', 'resumeEndlessRun', 'abandonEndlessRun', 'claimEndlessReward']);
type Query = { text: string; params: unknown[] };
type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;

function queuedQuery(strings: TemplateStringsArray, ...params: unknown[]): Query {
  return { text: strings.reduce((text, part, index) => text + part + (index < params.length ? `$${index + 1}` : ''), ''), params };
}

export function localEndlessPlugin(dataDirectory = 'node_modules/.td-local-endless'): Plugin {
  let db: PGlite | undefined;
  let initialization: Promise<void> | undefined;
  let handler: Promise<Handler> | undefined;
  let queryTail = Promise.resolve();
  const globals = globalThis as typeof globalThis & { __tdLocalEndlessSql?: SqlClient };
  const enqueue = <T>(operation: () => Promise<T>): Promise<T> => {
    const pending = queryTail.then(operation);
    queryTail = pending.then(() => {}, () => {});
    return pending;
  };
  const execute = async ({ text, params }: Query) => (await db!.query<Record<string, unknown>>(text, params)).rows;
  const sql = Object.assign(
    (strings: TemplateStringsArray, ...params: unknown[]) => enqueue(() => execute(queuedQuery(strings, ...params))),
    {
      query: (text: string, params: unknown[] = []) => enqueue(() => execute({ text, params })),
      transaction: (factory: (tx: unknown) => Query[]) => enqueue(async () => {
        const tx = Object.assign(queuedQuery, { query: (text: string, params: unknown[] = []) => ({ text, params }) });
        await db!.exec('BEGIN');
        try {
          const results = [];
          for (const query of factory(tx)) results.push(await execute(query));
          await db!.exec('COMMIT');
          return results;
        } catch (error) {
          await db!.exec('ROLLBACK');
          throw error;
        }
      }),
    },
  ) as SqlClient;

  return {
    name: 'td-local-endless-playtest',
    apply: 'serve',
    enforce: 'pre',
    resolveId(source, importer, options) {
      if (options.ssr && /(?:^|\/)_db\.(?:js|ts)$/.test(source) && importer?.replaceAll('\\', '/').includes('/api/')) return VIRTUAL_DB;
    },
    load(id) {
      if (id !== VIRTUAL_DB) return;
      return `import crypto from 'node:crypto';
        export const getSql = () => globalThis.__tdLocalEndlessSql;
        export const ensureTables = async () => {};
        export const ensurePlayer = async pid => {
          if (pid !== '${LOCAL_PLAYER_ID}') throw new Error('Local playtest account only');
        };
        export const createId = prefix => prefix + '_' + crypto.randomUUID();`;
    },
    async closeBundle() {
      await initialization?.catch(() => {});
      await queryTail;
      await db?.close();
      if (globals.__tdLocalEndlessSql === sql) delete globals.__tdLocalEndlessSql;
    },
    configureServer(server) {
      const initialize = () => initialization ??= (async () => {
        const dataDir = path.resolve(server.config.root, dataDirectory);
        await mkdir(dataDir, { recursive: true });
        db = new PGlite(dataDir);
        await db.waitReady;
        await db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY)');
        const applied = new Set((await db.query<{ id: string }>('SELECT id FROM schema_migrations')).rows.map(row => row.id));
        for (const migration of DATABASE_MIGRATIONS) {
          if (applied.has(migration.id)) continue;
          await db.transaction(async tx => {
            for (const statement of migration.statements) await tx.exec(statement);
            await tx.query('INSERT INTO schema_migrations(id) VALUES ($1)', [migration.id]);
          });
        }
        await db.query('INSERT INTO players(player_id) VALUES ($1) ON CONFLICT DO NOTHING', [LOCAL_PLAYER_ID]);
        await db.query('INSERT INTO player_wallet(player_id,coins,diamonds) VALUES ($1,0,0) ON CONFLICT DO NOTHING', [LOCAL_PLAYER_ID]);
        globals.__tdLocalEndlessSql = sql;
      })();
      server.middlewares.use('/__td_playtest/endless', (req, res) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const reply = (status: number, error: string) => { res.statusCode = status; res.end(JSON.stringify({ error })); };
        if (req.method !== 'POST') { reply(405, 'POST required'); return; }
        const origin = req.headers.origin;
        let sameOrigin = !origin;
        try { if (origin) sameOrigin = new URL(origin).host === req.headers.host; } catch { /* Reject malformed origins. */ }
        if (req.headers['x-td-local-playtest'] !== '1' || !sameOrigin) {
          reply(403, 'Local playtest request required'); return;
        }
        void (async () => {
          let size = 0;
          const chunks: Buffer[] = [];
          for await (const chunk of req) {
            size += chunk.length;
            if (size > ENDLESS_SAVE_MAX_BYTES + 4096) { reply(413, '存档数据过大。'); return; }
            chunks.push(Buffer.from(chunk));
          }
          let body: Record<string, unknown>;
          try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
          catch { reply(400, 'Invalid JSON'); return; }
          if (!body || Array.isArray(body) || !ACTIONS.has(String(body.action))) { reply(400, 'Unsupported local playtest action'); return; }
          await initialize();
          handler ??= server.ssrLoadModule('/api/progress.ts').then(module => module.default as Handler);
          const request = { ...req, method: 'POST', body, headers: { authorization: `Bearer ${issueToken({ pid: LOCAL_PLAYER_ID })}` } } as VercelRequest;
          const response = Object.assign(res, {
            status(code: number) { res.statusCode = code; return response; },
            json(value: unknown) { res.end(JSON.stringify(value)); return response; },
          }) as unknown as VercelResponse;
          await (await handler)(request, response);
        })().catch(error => {
          server.config.logger.error(`Local endless playtest failed: ${String(error)}`);
          if (!res.writableEnded) reply(500, '本地测试数据库操作失败，请查看开发服务器日志。');
        });
      });
    },
  };
}
