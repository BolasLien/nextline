// App shell 用 react-dom/server 渲染（不需要瀏覽器）：側欄項目、手機分頁列、目前頁標示、深淺色切換都在。
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { createApiClient } from '../api/client';

function render(path: string): string {
  // SSR 不會跑 effect，所以不會真的打 API；資料區塊停在載入中。
  const client = createApiClient({ fetch: () => Promise.reject(new Error('不該打 API')) });
  return renderToString(
    <MemoryRouter initialEntries={[path]}>
      <App client={client} theme="system" />
    </MemoryRouter>,
  );
}

function text(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
}

describe('App shell', () => {
  it('桌面側欄：搜尋、開票、等你、看板、全部的票、Project、外觀；三區、Sprint、「我的 view」拿掉了（NX-160）', () => {
    const html = render('/');
    const t = text(html);
    for (const label of ['搜尋', '建立票', '等你', '看板', '全部的票', '數據', 'Project', '全部 Project', '外觀', '跟系統', '淺色', '深色']) {
      expect(t, label).toContain(label);
    }
    for (const gone of ['三區', 'Sprint', '我的 view', 'Agent 工作中']) expect(t, gone).not.toContain(gone);
    expect(html).not.toContain('href="/zones"');
    expect(html).not.toContain('href="/sprints');
    expect(html).toContain('aria-label="主要"');
  });

  it('「連線與設定」：側欄有入口，/settings 是唯讀資訊頁，不是「設定尚未完成」空頁（NX-286）', () => {
    expect(render('/')).toContain('href="/settings"');
    for (const path of ['/settings', '/settings/connect']) {
      const t = text(render(path));
      expect(t, path).toContain('連線與設定');
      expect(t, path).toContain('目前執行環境');
      expect(t, path).toContain('擁有者名稱');
      expect(t, path).toContain('MCP 網址');
      expect(t, path).toContain('REST API 網址');
      expect(t, path).toContain('claude mcp add');
      expect(t, path).not.toContain('尚未完成');
    }
  });

  it('手機分頁列五格＋開票 FAB', () => {
    const t = text(render('/'));
    expect(t).toMatch(/看板 等你 全部 搜尋 更多/);
    expect(render('/')).toContain('aria-label="建立票"');
  });

  it('目前頁用 aria-current 標示；等你（待驗收）和全部的票分得開', () => {
    // React 輸出的屬性順序：class、aria-current、href
    const sideAll = 'class="nl-nav-item" aria-current="page" href="/issues"';
    const sideWaiting = 'class="nl-nav-item" aria-current="page" href="/issues?status=in_review"';
    const issues = render('/issues');
    expect(issues).toContain(sideAll);
    expect(issues).not.toContain(sideWaiting);
    expect(issues).toContain('class="nl-tab" aria-current="page" href="/issues"');
    const waiting = render('/issues?status=in_review');
    expect(waiting).toContain(sideWaiting);
    expect(waiting).not.toContain(sideAll);
    expect(waiting).toContain('class="nl-tab" aria-current="page" href="/issues?status=in_review"');
    expect(text(waiting)).toContain('等你');
  });

  it('拿掉的頁面（三區、Sprint、我的 view）有路由接住（轉回看板，瀏覽器 e2e 驗轉址），不是「找不到」也不是「還在做」', () => {
    for (const path of ['/zones', '/sprints/3', '/views/1']) {
      const t = text(render(path));
      expect(t, path).not.toContain('找不到這一頁');
      expect(t, path).not.toContain('還在做');
    }
  });

  it('Project 列表、Project 頁先顯示載入中', () => {
    expect(render('/projects')).toContain('aria-label="Project 載入中"');
    expect(render('/projects/3')).toContain('aria-label="Project 載入中"');
    expect(text(render('/projects/abc'))).toContain('找不到這個 Project');
  });

  it('看板、全部的票、數據頁先顯示載入中', () => {
    expect(render('/')).toContain('aria-label="看板載入中"');
    expect(render('/issues')).toContain('aria-label="全部的票載入中"');
    const stats = render('/stats');
    expect(stats).toContain('aria-label="數據載入中"');
    expect(stats).toContain('class="nl-nav-item" aria-current="page" href="/stats"');
  });

  it('外觀切換標出目前的選擇', () => {
    expect(render('/')).toMatch(/aria-pressed="true"[^>]*>跟系統/);
  });

  it('Access 登入（正式站）的側欄與手機「更多」都有登出，連到 Access 的登出網址（NX-226）', () => {
    const html = render('/');
    const links = html.match(/<a[^>]*href="\/cdn-cgi\/access\/logout"[^>]*>登出<\/a>/g) ?? [];
    expect(links.length).toBeGreaterThanOrEqual(1);
  });

  it('桌面側欄左下只有齒輪＋Settings，「連線與設定」、外觀、登出收在展開區，預設收合（NX-286）', () => {
    const html = render('/');
    const navStart = html.indexOf('aria-label="主要"');
    const side = html.slice(navStart, html.indexOf('</nav>', navStart));
    const toggle = /<button[^>]*class="nl-nav-item nl-settings-toggle"[^>]*aria-expanded="false"[^>]*aria-controls="([^"]+)"[^>]*>(.*?)<\/button>/.exec(side);
    expect(toggle).not.toBeNull();
    expect(text(toggle?.[2] ?? '').trim()).toBe('Settings');
    const panelId = toggle?.[1] ?? '';
    expect(side).toMatch(new RegExp(`<div class="nl-settings-panel" id="${panelId}" hidden=""`));
    // 按鈕在展開區前面（Tab 順序）；展開區照原型：連線與設定 → 外觀 → 登出
    const order = ['nl-settings-toggle', `id="${panelId}"`, 'href="/settings"', '外觀', '/cdn-cgi/access/logout'].map((k) => side.indexOf(k));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((x, y) => x - y)).toEqual(order);
    // 展開區外面不再有第二個「連線與設定」、外觀或登出
    const outside = side.slice(0, side.indexOf('class="nl-settings"'));
    for (const gone of ['href="/settings"', '外觀', '登出']) expect(outside, gone).not.toContain(gone);
  });

  it('不存在的網址顯示找不到', () => {
    expect(text(render('/nope/really'))).toContain('找不到這一頁');
  });
});
