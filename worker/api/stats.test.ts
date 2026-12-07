import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { testApp as worker, type TestEnv as Env } from '../test/app';
import { createDatabase, type TestDatabase } from '../test/database';
import { routeApi } from './index';
import { ownerWriter } from './owner';
import { computeStats, type StatsResponse } from './stats';

const TOKEN = 'test-token';
let database: TestDatabase;
let env: Env;

beforeEach(async () => {
  database = await createDatabase();
  env = { DB: database.db, API_TOKEN: TOKEN };
});
afterEach(async () => { await database.close(); });

async function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = { Authorization: `Bearer ${TOKEN}` },
): Promise<{ status: number; body: Record<string, unknown> }> {
  const init: RequestInit = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    (init.headers as Record<string, string>)['Content-Type'] = 'application/json';
  }
  const res = await worker.fetch(new Request(`https://x${path}`, init), env);
  const json: unknown = await res.json();
  return { status: res.status, body: json as Record<string, unknown> };
}

// 網頁（/app-api）的寫入：author／actor 由伺服器設成 owner（NX-233）；token 不能用 你 的名字。
async function asOwner(method: string, path: string, body: unknown): Promise<void> {
  const req = new Request(`https://x${path}`, { method, body: JSON.stringify(body) });
  const res = await routeApi(req, database.db, new URL(req.url), ownerWriter('你'));
  expect(res.ok).toBe(true);
}

describe('GET /api/stats', () => {
  it('空資料庫回傳合法結構且全為 0', async () => {
    const r = await call('GET', '/api/stats');
    expect(r.status).toBe(200);
    const data = r.body as unknown as StatsResponse;
    expect(data.range).toBe('30');
    expect(data.tz_offset).toBe(480);
    expect(data.owner).toBe('你');
    expect(data.summary).toEqual({
      done_count: 0,
      active_days: 0,
      longest_streak: 0,
      weekly_avg: 0,
      human_actions: 0,
      agent_actions: 0,
      agent_ratio: 0,
    });
    expect(data.done_by_day).toEqual({});
    expect(data.activity_by_day).toEqual({});
    expect(data.weekly_trend).toHaveLength(5);
    expect(data.by_project).toEqual([]);
    expect(data.actors).toEqual([]);
    expect(data.hours.human).toHaveLength(24);
    expect(data.hours.agent).toHaveLength(24);
  });

  it('參數錯誤回 400；不支援的方法回 405', async () => {
    expect((await call('GET', '/api/stats?range=7')).status).toBe(400);
    expect((await call('GET', '/api/stats?tz_offset=abc')).status).toBe(400);
    expect((await call('GET', '/api/stats?tz_offset=999')).status).toBe(400);
    expect((await call('POST', '/api/stats', {})).status).toBe(405);
  });

  it('正確計算完成量、專案分布、連續天數、封存排除、時區與人機協作（UTC+8）', async () => {
    const p1 = (await call('POST', '/api/projects', { name: 'Nextline' })).body.id as number;
    const p2 = (await call('POST', '/api/projects', { name: 'SayType' })).body.id as number;

    // 固定現在時間：台北 2026-11-27 12:00（UTC 04:00）
    const nowMs = Date.parse('2026-11-27T04:00:00Z');

    // 1) 台北 2026-11-27 01:30（UTC 2026-11-26 17:30）完成一張 Nextline 票
    const i1 = await call('POST', '/api/issues', {
      title: '凌晨巡票完成',
      status: 'Done',
      project_id: p1,
      created_at: '2026-11-26T10:00:00Z',
      completed_at: '2026-11-26T17:30:00Z',
    });
    // 2) 台北 2026-11-26 15:00（UTC 2026-11-26 07:00）完成一張 SayType 票
    await call('POST', '/api/issues', {
      title: '下午完成',
      status: 'Done',
      project_id: p2,
      created_at: '2026-11-25T05:00:00Z',
      completed_at: '2026-11-26T07:00:00Z',
    });
    // 3) 台北 2026-11-25 10:00 完成一張未分類票（形成 11-25、11-26、11-27 連續 3 天）
    await call('POST', '/api/issues', {
      title: '未分類完成',
      status: 'Done',
      created_at: '2026-11-24T02:00:00Z',
      completed_at: '2026-11-25T02:00:00Z',
    });
    // 4) 60 天前完成一張 Nextline 票（台北 2026-09-28）：30 天不含、90 天含
    await call('POST', '/api/issues', {
      title: '兩個月前完成',
      status: 'Done',
      project_id: p1,
      created_at: '2026-09-27T02:00:00Z',
      completed_at: '2026-09-28T02:00:00Z',
    });
    // 5) 已封存的 Done 票（不應計入任何統計）
    const archived = await call('POST', '/api/issues', {
      title: '已封存票',
      status: 'Done',
      project_id: p1,
      created_at: '2026-11-26T01:00:00Z',
      completed_at: '2026-11-26T02:00:00Z',
    });
    await asOwner('PATCH', `/api/issues/${String(archived.body.identifier)}`, { archived: true });

    // 6) 一張待驗收票
    const review = await call('POST', '/api/issues', {
      title: '待驗收的票',
      status: 'In Review',
      project_id: p1,
      created_at: '2026-11-26T03:00:00Z',
    });

    // 留言：你 在台北 10:00（UTC 02:00）留 1 則；my-agent 在台北 01:30（UTC 前一天 17:30）留 2 則
    await asOwner('POST', `/api/issues/${String(i1.body.identifier)}/comments`, {
      body: '看起來不錯',
      created_at: '2026-11-26T02:00:00Z',
    });
    await call('POST', `/api/issues/${String(review.body.identifier)}/comments`, {
      author: 'my-agent',
      body: '半夜巡票 1',
      created_at: '2026-11-26T17:30:00Z',
    });
    await call('POST', `/api/issues/${String(review.body.identifier)}/comments`, {
      author: 'my-agent',
      body: '半夜巡票 2',
      created_at: '2026-11-26T17:45:00Z',
    });

    const s30 = await computeStats(database.db, { range: '30', tzOffset: 480, owner: '你', nowMs });
    expect(s30.generated_at).toBe('2026-11-27');
    expect(s30.open_counts.Done).toBe(4);
    expect(s30.open_counts['In Review']).toBe(1);
    expect(s30.summary.done_count).toBe(3);
    expect(s30.summary.active_days).toBe(3);
    expect(s30.summary.longest_streak).toBe(3);
    expect(s30.summary.human_actions).toBe(1);
    expect(s30.summary.agent_actions).toBe(2);
    expect(s30.summary.agent_ratio).toBe(67);

    // 台北時區：UTC 2026-11-26T17:30:00Z 應歸在 2026-11-27 的 01 時
    expect(s30.done_by_day['2026-11-27']?.map((x) => x.title)).toEqual(['凌晨巡票完成']);
    expect(s30.done_by_day['2026-11-26']?.map((x) => x.title)).toEqual(['下午完成']);
    expect(s30.hours.human[10]).toBe(1);
    expect(s30.hours.agent[1]).toBe(2);

    // 專案分布（30 天內：Nextline 1、SayType 1、未分類 1）
    expect(s30.by_project).toHaveLength(3);
    expect(s30.by_project.map((p) => p.project_name).sort()).toEqual(['Nextline', 'SayType', '未分類']);

    // 人機分工
    expect(s30.actors).toEqual([
      { name: 'my-agent', is_human: false, count: 2 },
      { name: '你', is_human: true, count: 1 },
    ]);

    // 切到 90 天：應包含兩個月前的 Nextline 票
    const s90 = await computeStats(database.db, { range: '90', tzOffset: 480, owner: '你', nowMs });
    expect(s90.summary.done_count).toBe(4);
    expect(s90.weekly_trend).toHaveLength(8);
    expect(s90.by_project[0]).toEqual({ project_id: p1, project_name: 'Nextline', count: 2 });

    // 自訂 owner 名稱也能正確辨識人 vs AI
    const customOwner = await computeStats(database.db, { range: '30', tzOffset: 480, owner: 'my-agent', nowMs });
    expect(customOwner.summary.human_actions).toBe(2);
    expect(customOwner.summary.agent_actions).toBe(1);

    // 合併 Project（NX-282）：來源 Project 的完成票併入目標統計，且不汙染人機動作數與動態
    const mergeRes = await call('POST', `/api/projects/${String(p2)}/merge`, { target_project_id: p1 });
    expect(mergeRes.status).toBe(200);
    const afterMerge = await computeStats(database.db, { range: '30', tzOffset: 480, owner: '你', nowMs });
    expect(afterMerge.summary.done_count).toBe(3);
    expect(afterMerge.summary.human_actions).toBe(1);
    expect(afterMerge.summary.agent_actions).toBe(2);
    expect(afterMerge.by_project).toEqual([
      { project_id: p1, project_name: 'Nextline', count: 2 },
      { project_id: null, project_name: '未分類', count: 1 },
    ]);
  });
});
