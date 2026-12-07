// NX-273：「數據」頁（/stats）端對端驗收：
//   1. 桌面側欄點「數據」進入 /stats，顯示 4 個 KPI、52 週棋盤格、每週完成趨勢、各 Project 完成量、人機協作分工、24 小時活動分布，且數據與 /app-api/stats 一致
//   2. 棋盤格切換「完成票數／全部動態」、點擊日期格展開當日完成票、點票開預覽面板
//   3. 切換「近 30 天／近 90 天／全部」區間，KPI 與專案分布跟著更新
//   4. 手機 375 從「更多」sheet 點「數據」進入 /stats
//   5. 1280／375 × 淺色／深色截圖，量測沒有整頁橫向捲動
// 用法（repo 根目錄）：
//   PLAYWRIGHT_MODULE=<playwright 套件的 index.mjs> [CHROMIUM_PATH=<chromium>] [E2E_PORT=8802] node scripts/e2e/stats.mjs
// 輸出：.scratch/screenshots/stats/e2e-*.png、.scratch/screenshots/stats/e2e-result.json。

/* global document -- page.evaluate 裡的程式在瀏覽器跑 */
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = join(repo, '.scratch/screenshots/stats');
const persist = join(repo, '.scratch/e2e-stats', new Date().toISOString().replace(/[:.]/g, '-'));
mkdirSync(outDir, { recursive: true });
mkdirSync(persist, { recursive: true });
const PORT = Number(process.env.E2E_PORT ?? 8802);
const BASE = `http://localhost:${String(PORT)}`;
// agent 的寫入（comment author、變更紀錄 actor 不是 owner）走 /api＋這把 token；/app-api 一律記成 owner（NX-233）。
const AGENT_TOKEN = randomBytes(32).toString('hex');

const results = [];
function step(name, ok, detail = {}) {
  results.push({ name, ok, ...detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${Object.keys(detail).length ? ` ${JSON.stringify(detail)}` : ''}`);
  if (!ok) throw new Error(`步驟失敗：${name}`);
}

const migrate = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'nextline', '--local', '--persist-to', persist], {
  cwd: repo,
  encoding: 'utf8',
  env: { ...process.env, CI: '1' },
});
if (migrate.status !== 0) {
  console.error(migrate.stdout, migrate.stderr);
  throw new Error('本機 D1 migration 失敗');
}

const dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--persist-to', persist, '--show-interactive-dev-session=false', '--var', `API_TOKEN:${AGENT_TOKEN}`], {
  cwd: repo,
  env: { ...process.env, CI: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
  detached: true,
});
let devLog = '';
dev.stdout.on('data', (b) => { devLog += String(b); });
dev.stderr.on('data', (b) => { devLog += String(b); });

async function waitHealth() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch {
      // 還沒起來
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`wrangler dev 沒起來：\n${devLog.slice(-2000)}`);
}

async function api(method, path, body) {
  const res = await fetch(`${BASE}/app-api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Origin: BASE, 'X-Requested-With': 'XMLHttpRequest' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} → ${String(res.status)} ${JSON.stringify(json)}`);
  return json;
}

async function agentApi(method, path, body) {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${AGENT_TOKEN}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} /api${path} → ${String(res.status)} ${JSON.stringify(json)}`);
  return json;
}

function isoDaysAgo(daysAgo, taipeiHour) {
  const now = new Date();
  const ms = now.getTime() - daysAgo * 86_400_000;
  // 換算成 UTC 時間使台北時間（UTC+8）正好在 taipeiHour
  const local = new Date(ms + 480 * 60_000);
  const y = local.getUTCFullYear();
  const m = String(local.getUTCMonth() + 1).padStart(2, '0');
  const d = String(local.getUTCDate()).padStart(2, '0');
  const localMidnightUtcMs = Date.parse(`${String(y)}-${m}-${d}T00:00:00Z`) - 480 * 60_000;
  return {
    day: `${String(y)}-${m}-${d}`,
    iso: new Date(localMidnightUtcMs + taipeiHour * 3_600_000).toISOString(),
  };
}

async function seed() {
  const pNextline = await api('POST', '/projects', { name: 'Nextline' });
  const pSayType = await api('POST', '/projects', { name: 'SayType' });
  const pSite = await api('POST', '/projects', { name: '作品集網站' });

  const d0 = isoDaysAgo(0, 10);
  const d1a = isoDaysAgo(1, 11);
  const d1b = isoDaysAgo(1, 15);
  const d2 = isoDaysAgo(2, 14);
  const d8 = isoDaysAgo(8, 16);
  const d45 = isoDaysAgo(45, 13);

  const iToday = await api('POST', '/issues', {
    title: '新增數據頁棋盤格',
    status: 'Done',
    project_id: pNextline.id,
    created_at: isoDaysAgo(1, 9).iso,
    completed_at: d0.iso,
  });
  const iYest1 = await api('POST', '/issues', {
    title: '作品集首頁 RWD 調整',
    status: 'Done',
    project_id: pSite.id,
    created_at: isoDaysAgo(2, 10).iso,
    completed_at: d1a.iso,
  });
  await api('POST', '/issues', {
    title: 'SayType 錄音暖機修正',
    status: 'Done',
    project_id: pSayType.id,
    created_at: isoDaysAgo(2, 11).iso,
    completed_at: d1b.iso,
  });
  await api('POST', '/issues', {
    title: '每週巡票腳本整理',
    status: 'Done',
    project_id: pNextline.id,
    created_at: isoDaysAgo(3, 10).iso,
    completed_at: d2.iso,
  });
  await api('POST', '/issues', {
    title: '未分類小任務',
    status: 'Done',
    created_at: isoDaysAgo(9, 10).iso,
    completed_at: d8.iso,
  });
  // 45 天前完成：30 天不含、90 天含
  await api('POST', '/issues', {
    title: '上個月完成的老任務',
    status: 'Done',
    project_id: pSayType.id,
    created_at: isoDaysAgo(46, 10).iso,
    completed_at: d45.iso,
  });
  // 已封存的 Done 票（不應計入）
  const iArchived = await api('POST', '/issues', {
    title: '已封存的廢票',
    status: 'Done',
    project_id: pNextline.id,
    created_at: d1a.iso,
    completed_at: d1a.iso,
  });
  await api('PATCH', `/issues/${iArchived.identifier}`, { archived: true, actor: '你' });

  // 待驗收與進行中各 1 張
  const iReview = await api('POST', '/issues', { title: '等 你 驗收的票', status: 'In Review', project_id: pNextline.id });
  await api('POST', '/issues', { title: '進行中的票', status: 'In Progress', project_id: pSayType.id });

  // 留言（人機協作與 24 小時活動）
  await api('POST', `/issues/${iToday.identifier}/comments`, { author: '你', body: '規格確認', created_at: isoDaysAgo(1, 10).iso });
  await agentApi('POST', `/issues/${iToday.identifier}/comments`, { author: 'nextline agent', body: '已實作完成', created_at: isoDaysAgo(1, 14).iso });
  await agentApi('POST', `/issues/${iReview.identifier}/comments`, { author: 'my-agent', body: '凌晨巡票檢查', created_at: isoDaysAgo(1, 1).iso });
  await agentApi('POST', `/issues/${iReview.identifier}/comments`, { author: 'my-agent', body: '補充驗證證據', created_at: isoDaysAgo(1, 2).iso });

  return { yestDay: d1a.day, iYest1 };
}

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(300);
}

async function noHScroll(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('.vh, [inert], [aria-hidden="true"], .hm-scroll')) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > vw + 1) bad.push(el.className || el.tagName);
    }
    return { vw, docScroll: document.documentElement.scrollWidth, bad: bad.slice(0, 5) };
  });
}

let browser;
try {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  await waitHealth();
  const seeded = await seed();

  const api30 = await api('GET', '/stats?range=30&tz_offset=480');
  const api90 = await api('GET', '/stats?range=90&tz_offset=480');
  step('API 統計與資料庫一致（30 天 5 張、90 天 6 張、待驗收 1 張）',
    api30.summary.done_count === 5 && api90.summary.done_count === 6 && api30.open_counts['In Review'] === 1,
    { done30: api30.summary.done_count, done90: api90.summary.done_count, review: api30.open_counts['In Review'] });

  // ===== 1280 × 淺色／深色 =====
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => { errors.push(String(e)); });

    await page.goto(`${BASE}/`);
    await page.locator('.nl-sidebar').getByRole('link', { name: '數據' }).click();
    await page.locator('[data-kpi="done"]').waitFor();
    await settle(page);

    const kpiDone = (await page.locator('[data-kpi="done"]').textContent())?.trim();
    const kpiDays = (await page.locator('[data-kpi="days"]').textContent())?.trim();
    const cells = await page.locator('.hm-cell').count();
    step(`1280 ${scheme}：側欄進入 /stats，KPI 與 52 週棋盤格（364 格）正確顯示`,
      page.url().endsWith('/stats') && kpiDone === '5' && kpiDays === '4 天' && cells === 364,
      { kpiDone, kpiDays, cells });

    const ov = await noHScroll(page);
    step(`1280 ${scheme}：沒有整頁橫向捲動`, ov.bad.length === 0 && ov.docScroll <= ov.vw, ov);
    await page.screenshot({ path: join(outDir, `e2e-stats-1280-${scheme}.png`), fullPage: true });

    if (scheme === 'light') {
      // 切換棋盤格指標：全部動態
      await page.locator('[data-hm-mode="activity"]').click();
      await page.waitForTimeout(100);
      const hmText = (await page.locator('[data-hm-summary]').textContent()) ?? '';
      step('1280：切換棋盤格為「全部動態」', (await page.locator('.hm-grid.mode-activity').count()) === 1 && hmText.includes('動態'), { hmText });

      // 點擊昨天的格子，展開當日完成票並開預覽面板
      await page.locator(`.hm-cell[data-day="${seeded.yestDay}"]`).click();
      await page.waitForTimeout(100);
      const dayTitle = (await page.locator('[data-day-title]').textContent())?.trim();
      const dayCount = await page.locator('.day-item').count();
      step('1280：點擊昨天格子展開當日完成票（2 張）', dayTitle === seeded.yestDay && dayCount === 2, { dayTitle, dayCount });

      await page.locator('.day-item', { hasText: seeded.iYest1.identifier }).click();
      await page.locator('.nl-peek').waitFor();
      step('1280：點擊當日完成票可打開右側預覽面板', (await page.locator('.nl-peek').count()) === 1);
      await page.keyboard.press('Escape');

      // 切換區間為近 90 天
      await page.locator('[data-range="90"]').click();
      await settle(page);
      const kpiDone90 = (await page.locator('[data-kpi="done"]').textContent())?.trim();
      step('1280：切換「近 90 天」後完成票數更新為 6', kpiDone90 === '6', { kpiDone90 });
    }

    step(`1280 ${scheme}：沒有頁面錯誤`, errors.length === 0, { errors });
    await ctx.close();
  }

  // ===== 375 × 淺色／深色 =====
  for (const scheme of ['light', 'dark']) {
    const m = await browser.newContext({
      viewport: { width: 375, height: 812 },
      colorScheme: scheme,
      hasTouch: true,
      isMobile: true,
      deviceScaleFactor: 2,
    });
    const mp = await m.newPage();
    const errors = [];
    mp.on('pageerror', (e) => { errors.push(String(e)); });

    await mp.goto(`${BASE}/`);
    await mp.locator('.nl-tabbar').getByRole('button', { name: '更多' }).tap();
    await mp.locator('.nl-sheet').getByRole('link', { name: '數據' }).tap();
    await mp.locator('[data-kpi="done"]').waitFor();
    await settle(mp);

    const ov = await noHScroll(mp);
    step(`375 ${scheme}：從手機「更多」進入 /stats 且沒有橫向捲動`,
      mp.url().endsWith('/stats') && ov.bad.length === 0 && ov.docScroll <= ov.vw, ov);
    await mp.screenshot({ path: join(outDir, `e2e-stats-375-${scheme}.png`), fullPage: true });
    step(`375 ${scheme}：沒有頁面錯誤`, errors.length === 0, { errors });
    await m.close();
  }

  writeFileSync(join(outDir, 'e2e-result.json'), `${JSON.stringify({ ok: true, base: BASE, persist, results }, null, 2)}\n`);
  console.log(`\n全部通過（${String(results.length)} 步），截圖在 ${outDir}`);
} catch (e) {
  writeFileSync(join(outDir, 'e2e-result.json'), `${JSON.stringify({ ok: false, error: String(e?.stack ?? e), results }, null, 2)}\n`);
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  try {
    process.kill(-dev.pid, 'SIGTERM');
  } catch {
    // 已經結束
  }
}
