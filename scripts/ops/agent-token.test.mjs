// NX-227：管理腳本產生的 SQL，套在真 schema 上，伺服器端的驗證要認得、撤銷後要拒絕。
import { describe, it, expect } from 'vitest';
import { openSqlite } from '../../worker/test/d1';
import { SqliteAdapter } from '../../worker/adapters/sqlite';
import { hasValidToken } from '../../worker/api/auth';
import { createSql, revokeSql, LIST_SQL, checkName, sha256Hex, DEFAULT_DAYS } from './agent-token.mjs';

const request = (token) => new Request('https://x/api/issues', { headers: { Authorization: `Bearer ${token}` } });

describe('agent-token 腳本', () => {
  it('create 只存雜湊、預設 90 天到期；revoke 後那把被拒、其他把照常', async () => {
    const sqlite = openSqlite();
    const env = { DB: new SqliteAdapter(sqlite) };
    const now = new Date('2026-11-21T00:00:00.000Z');
    const a = createSql('claude-code', DEFAULT_DAYS, now);
    const b = createSql('codex', DEFAULT_DAYS, now);
    sqlite.exec(a.sql);
    sqlite.exec(b.sql);
    expect(a.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a.sql).not.toContain(a.token);
    expect(a.expires).toBe('2027-02-19T00:00:00.000Z');
    expect(sqlite.prepare('SELECT token_hash FROM agent_tokens WHERE name = ?').get('codex').token_hash).toBe(sha256Hex(b.token));

    const at = new Date('2026-12-01T00:00:00.000Z');
    expect(await hasValidToken(request(a.token), env, at)).toBe(true);
    expect(await hasValidToken(request(b.token), env, at)).toBe(true);
    expect(sqlite.prepare(revokeSql('codex', at)).all()).toHaveLength(1);
    expect(sqlite.prepare(revokeSql('codex', at)).all()).toHaveLength(0);
    expect(await hasValidToken(request(b.token), env, at)).toBe(false);
    expect(await hasValidToken(request(a.token), env, at)).toBe(true);
    // 到期後拒絕
    expect(await hasValidToken(request(a.token), env, new Date('2027-02-19T00:00:00.001Z'))).toBe(false);

    const rows = sqlite.prepare(LIST_SQL).all();
    expect(rows.map((r) => [r.name, r.revoked_at])).toEqual([['claude-code', null], ['codex', at.toISOString()]]);
    expect(Object.keys(rows[0])).not.toContain('token_hash');
    sqlite.close();
  });

  it('名稱與天數有白名單，不會把外來字串放進 SQL', () => {
    for (const bad of ["x'; DROP TABLE issues; --", 'Claude', '', '-a', 'a'.repeat(41)]) expect(() => checkName(bad)).toThrow();
    expect(() => revokeSql("codex' OR 1=1 --")).toThrow();
    expect(() => createSql('codex', 0)).toThrow();
    expect(() => createSql('codex', 366)).toThrow();
    expect(() => createSql('codex', 1.5)).toThrow();
  });
});
