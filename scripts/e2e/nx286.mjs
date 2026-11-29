/* global document, window, getComputedStyle */
// NX-286：全新資料庫第一次登入的空看板與「連線與設定」頁。Node 自架（:3015、.scratch/e2e-nx286/），
// 擁有者名稱用 --owner-name 設成非預設值，確認頁面顯示的是這個部署的名字、不是寫死的。
// 1280／375 × 淺色／深色：空看板四欄骨架＋各欄提示、沒有「沒有票」空頁；/settings 唯讀資訊、沒有「尚未完成」；
// 開一張票後空欄提示回到原本的「拖曳票到這裡」（有票的看板不變）。
// 桌面側欄左下的 Settings（NX-286 追加）：預設只有齒輪＋Settings；鍵盤 Enter 展開、Tab 進第一項、Esc 關閉回到按鈕；
// 點外面關閉；外觀實際切換 data-theme；進「連線與設定」後收合；Node 本機登出回到登入頁。手機「更多」入口照舊。
// 截圖與結果在 .scratch/screenshots/nx286/。
//   npm run build && PLAYWRIGHT_MODULE=… [CHROMIUM_PATH=…] node scripts/e2e/nx286.mjs
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';

const label = process.env.E2E_LABEL ? `${process.env.E2E_LABEL}-` : '';
const out = resolve('.scratch/screenshots/nx286');
const data = resolve('.scratch/e2e-nx286/data');
rmSync(resolve('.scratch/e2e-nx286'), { recursive: true, force: true });
mkdirSync(out, { recursive: true });
mkdirSync(data, { recursive: true });
const port = '3015';
const base = `http://127.0.0.1:${port}`;
const password = 'nx286 first run password';
const owner = '小安';
const env = { PATH: process.env.PATH, HOME: process.env.HOME, NEXTLINE_DATA_DIR: data, NEXTLINE_PORT: port };
const cli = (args, input) => {
  const result = spawnSync(process.execPath, ['dist/server/cli.mjs', ...args], { env, encoding: 'utf8', input });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};
cli(['init', '--password-stdin', '--owner-name', owner], password);
const token = cli(['rotate-token']);

let server;
let browser;
const results = [];
const screenshots = [];
const log = [];
const check = (name, detail = {}) => { results.push({ name, ...detail }); console.log(`PASS ${name}`); };
const api = async (path, method = 'GET', body) => {
  const res = await fetch(base + '/api' + path, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  assert.ok(res.ok, `${path}: ${res.status}`);
  return res.json();
};
async function start() {
  server = spawn(process.execPath, ['dist/server/main.mjs'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', (b) => log.push(String(b)));
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + '/health')).ok) return; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(log.join(''));
}
async function stop() {
  if (!server || server.exitCode !== null) return;
  const exited = new Promise((r) => server.once('exit', r));
  server.kill('SIGTERM');
  await exited;
}
function clearLimit() { const db = new DatabaseSync(join(data, 'nextline.sqlite')); db.exec('DELETE FROM local_login_limit'); db.close(); }
async function shot(page, name) {
  await page.waitForTimeout(150);
  const file = `${label}${name}.png`;
  await page.screenshot({ path: join(out, file), fullPage: true });
  const m = await page.evaluate(() => ({ width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth }));
  assert.equal(m.scrollWidth, m.clientWidth, `${name} 有橫向捲動`);
  screenshots.push({ name: file, ...m });
}
async function login(page) {
  await page.getByLabel('密碼', { exact: true }).fill(password);
  await page.getByRole('button', { name: '登入', exact: true }).click();
  await page.locator('.app').waitFor();
}
const theme = (page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'));
async function settingsMenu(page, tag, scheme) {
  const nav = page.getByRole('navigation', { name: '主要' });
  const toggle = nav.getByRole('button', { name: 'Settings', exact: true });
  const panel = page.locator('.nl-settings-panel');
  // 預設收合：只看到齒輪＋Settings，連線與設定／外觀／登出都看不到
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.ok(await toggle.locator('svg').isVisible(), '沒有齒輪圖示');
  assert.ok(!(await panel.isVisible()), '預設就展開');
  for (const name of ['連線與設定']) assert.equal(await nav.getByRole('link', { name }).count(), 0, name);
  assert.equal(await nav.getByRole('button', { name: '登出', exact: true }).count(), 0, '登出露在外面');
  assert.equal(await nav.getByRole('group', { name: '外觀' }).count(), 0, '外觀露在外面');
  await page.locator('.nl-sidebar').screenshot({ path: join(out, `${label}sidebar-settings-closed-${tag}.png`) });
  // 鍵盤：Enter 展開、Tab 進第一項「連線與設定」、Esc 關閉並回到 Settings
  await toggle.focus();
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true', 'Enter 沒展開');
  assert.ok(await panel.isVisible());
  const box = await panel.boundingBox(); const tb = await toggle.boundingBox();
  assert.ok(box && tb && box.y + box.height <= tb.y + 1, '不是往上展開');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), '連線與設定', 'Tab 沒進到第一項');
  await page.locator('.nl-sidebar').screenshot({ path: join(out, `${label}sidebar-settings-open-${tag}.png`) });
  await page.screenshot({ path: join(out, `${label}settings-menu-open-${tag}.png`) });
  await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'Esc 沒關閉');
  assert.ok(!(await panel.isVisible()));
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('nl-settings-toggle')), true, 'Esc 後焦點沒回到 Settings');
  // 再按 Enter 開、Enter 關（鍵盤開關）
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false', 'Enter 沒收合');
  // 外觀：實際切換主題（切到相反的再回到跟系統）
  await toggle.click();
  const other = scheme === 'light' ? '深色' : '淺色';
  await nav.getByRole('group', { name: '外觀' }).getByRole('button', { name: other }).click();
  assert.equal(await theme(page), scheme === 'light' ? 'dark' : 'light', '外觀沒切換');
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector('.nl-sidebar')).backgroundColor);
  await page.locator('.nl-sidebar').screenshot({ path: join(out, `${label}sidebar-settings-theme-${other}-${tag}.png`) });
  await nav.getByRole('group', { name: '外觀' }).getByRole('button', { name: '跟系統' }).click();
  assert.equal(await theme(page), null, '沒回到跟系統');
  assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.nl-sidebar')).backgroundColor), bg, '顏色沒變');
  // 點外面關閉
  await page.locator('.main').click({ position: { x: 600, y: 400 } });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false', '點外面沒關閉');
  check(`${tag} 桌面 Settings：預設收合、Enter／Tab／Esc、往上展開、外觀實際切換、點外面關閉`);
}
const colText = (page, col) => page.locator(`section[data-col="${col}"] .nl-col-empty`).innerText();

try {
  await start();
  assert.equal((await api('/issues')).issues.length, 0);
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? 'playwright');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });

  for (const width of [1280, 375]) for (const scheme of ['light', 'dark']) {
    clearLimit();
    const mobile = width === 375;
    const context = await browser.newContext({ viewport: { width, height: 860 }, colorScheme: scheme, ...(mobile ? { isMobile: true, hasTouch: true } : {}) });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + '/');
    await login(page);

    // 1. 空看板：四欄骨架、提示、原有開票入口；沒有「沒有票」空頁
    await page.locator('.nl-board').waitFor();
    const t = await page.locator('.app').innerText();
    assert.ok(!t.includes('沒有票\n') && (await page.getByRole('heading', { name: '沒有票' }).count()) === 0, '還有「沒有票」空頁');
    if (mobile) {
      for (const tab of ['Todo', '進行中', '待驗收', 'Done']) assert.equal(await page.getByRole('tab', { name: new RegExp(`^${tab}`) }).count(), 1, tab);
      assert.equal(await colText(page, 'todo'), '點右下角「＋」建立票。');
      assert.equal(await page.getByRole('button', { name: '建立票', exact: true }).count(), 1, 'FAB');
      await shot(page, `board-empty-${width}-${scheme}`);
      await page.getByRole('tab', { name: /^進行中/ }).click();
      assert.equal(await colText(page, 'in-progress'), '正在處理的票放在這裡。');
      await shot(page, `board-empty-in-progress-${width}-${scheme}`);
      await page.getByRole('tab', { name: /^待驗收/ }).click();
      assert.equal(await colText(page, 'in-review'), '等待確認結果或回覆修改的票放在這裡。');
      await shot(page, `board-empty-in-review-${width}-${scheme}`);
      await page.getByRole('tab', { name: /^Todo/ }).click();
    } else {
      for (const col of ['todo', 'in-progress', 'in-review', 'done']) assert.equal(await page.locator(`section[data-col="${col}"]`).count(), 1, col);
      assert.equal(await colText(page, 'todo'), '按 C 建立票。');
      assert.equal(await colText(page, 'in-progress'), '正在處理的票放在這裡。');
      assert.equal(await colText(page, 'in-review'), '等待確認結果或回覆修改的票放在這裡。');
      assert.equal(await colText(page, 'done'), '結案的票會保留最近 7 天。');
      assert.equal(await page.locator('.topbar').getByRole('button', { name: /^建立票/ }).count(), 1, '頁首建立票');
      assert.equal(await page.locator('[data-new="todo"]').count(), 1, '欄標題＋');
      await shot(page, `board-empty-${width}-${scheme}`);
    }
    check(`${width} ${scheme} 空看板四欄骨架＋提示＋原有開票入口`);

    // 2. 連線與設定：從側欄／更多進入
    if (mobile) {
      await page.getByRole('button', { name: '更多', exact: true }).click();
      await page.getByRole('dialog', { name: '更多' }).getByRole('link', { name: '連線與設定' }).click();
    } else {
      await settingsMenu(page, `${width}-${scheme}`, scheme);
      await page.getByRole('navigation', { name: '主要' }).getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('navigation', { name: '主要' }).getByRole('link', { name: '連線與設定' }).click();
      assert.equal(await page.locator('.nl-settings-toggle').getAttribute('aria-expanded'), 'false', '進設定頁後沒收合');
    }
    await page.locator('[data-owner]').waitFor();
    const s = await page.locator('.app').innerText();
    assert.ok(!s.includes('尚未完成'), '還是空頁');
    assert.equal(await page.locator('[data-owner]').innerText(), owner);
    assert.equal(await page.locator('[data-mcp-url]').innerText(), `${base}/mcp`);
    const cmd = await page.locator('[data-claude-command]').innerText();
    assert.ok(cmd.includes('selfhost:token') && cmd.includes(`nextline ${base}/mcp`), cmd);
    await shot(page, `settings-${width}-${scheme}`);
    if (mobile) {
      await page.locator('[data-claude-command]').scrollIntoViewIfNeeded();
      await shot(page, `settings-cmd-${width}-${scheme}`);
    }
    await page.getByRole('button', { name: '複製MCP 網址' }).click();
    await page.getByText('已複製到剪貼簿').first().waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), `${base}/mcp`);
    check(`${width} ${scheme} 連線與設定：擁有者「${owner}」、MCP 網址、Node 指令、複製`);

    // 4. 登出：桌面從 Settings、手機從「更多」；Node 本機登入，回到登入頁且看不到 App
    if (mobile) {
      await page.getByRole('button', { name: '更多', exact: true }).click();
      const sheet = page.getByRole('dialog', { name: '更多' });
      assert.equal(await sheet.getByRole('group', { name: '外觀' }).count(), 1, '更多沒有外觀');
      await sheet.getByRole('button', { name: '登出', exact: true }).click();
    } else {
      await page.getByRole('navigation', { name: '主要' }).getByRole('button', { name: 'Settings', exact: true }).click();
      await page.getByRole('navigation', { name: '主要' }).getByRole('button', { name: '登出', exact: true }).click();
    }
    await page.waitForURL(/\/login/);
    await page.getByLabel('密碼', { exact: true }).waitFor();
    assert.equal(await page.locator('.app').count(), 0);
    assert.equal((await page.request.get(base + '/app-api/owner')).status(), 401, '登出後 session 還有效');
    check(`${width} ${scheme} ${mobile ? '手機「更多」' : '桌面 Settings'}登出回到登入頁、session 失效`);

    assert.deepEqual(errors, []);
    await context.close();
  }

  // 3. 有票之後：空欄提示回到原本的文字（有票的看板不變）
  await api('/issues', 'POST', { title: 'NX-286 有票之後', status: 'Todo' });
  clearLimit();
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
  const page = await context.newPage();
  await page.goto(base + '/');
  await login(page);
  await page.locator('.nl-card').first().waitFor();
  assert.equal(await colText(page, 'in-progress'), '拖曳票到這裡。');
  assert.equal(await colText(page, 'in-review'), 'agent 完成的票顯示在這裡。');
  await shot(page, 'board-with-issue-1280-light');
  check('有票之後空欄提示回到「拖曳票到這裡」');
  await context.close();

  writeFileSync(join(out, `${label}result.json`), JSON.stringify({ ok: true, results, screenshots }, null, 2));
  console.log(`Evidence: ${out}`);
} catch (error) {
  writeFileSync(join(out, `${label}result.json`), JSON.stringify({ ok: false, error: String(error), results, screenshots }, null, 2));
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await stop();
}
