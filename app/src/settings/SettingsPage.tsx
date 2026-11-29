// 「連線與設定」（/settings，NX-286）：唯讀。顯示這個部署的擁有者名稱（GET /app-api/owner）、
// 給 agent 連的 MCP／REST API 網址，以及第一次連 Claude Code 的指令。不放表單：名稱與 token 都在伺服器端用 CLI 改。
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useApi } from '../api/ApiProvider';
import { isLocalAuth } from '../auth/Login';
import { actor } from '../owner/owner';
import { PageHeader } from '../shell/AppShell';
import { useToast } from '../toast/ToastProvider';
import { Skeleton } from '../ui/states';
import { connection } from './connection';
import '../ui/button.css';
import './settings.css';

export function SettingsPage() {
  const owner = useApi((api) => api.getOwner(), []);
  const runtime = isLocalAuth() ? 'node' : 'cloudflare';
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const c = connection(origin, runtime);
  const ownerName = owner.status === 'success' ? owner.data.name : owner.status === 'error' ? actor() : null;

  return (
    <>
      <PageHeader title="連線與設定">
        <span className="sp" />
        <Link className="nl-btn nl-btn--secondary nl-btn--sm" to="/">
          回看板
        </Link>
      </PageHeader>
      <div className="view">
        <div className="settings-wrap">
          <section className="settings-card" aria-labelledby="settings-env">
            <div className="settings-card-hd">
              <h2 id="settings-env">目前執行環境</h2>
              <span className="ro-tag">唯讀</span>
            </div>
            <Row label="擁有者名稱" copy={ownerName ?? undefined}>
              {ownerName === null ? <Skeleton width="short" /> : <span className="settings-val-owner" data-owner>{ownerName}</span>}
            </Row>
            <Row label="MCP 網址" copy={c.mcpUrl} help="給 Claude Code、Codex 連接的 MCP 端點。">
              <code className="settings-val-mono" data-mcp-url>{c.mcpUrl}</code>
            </Row>
            <Row label="REST API 網址" copy={c.apiUrl} help={<>沒載入 MCP 時的備援，請求帶 <code>Authorization: Bearer $NEXTLINE_API_TOKEN</code>。</>}>
              <code className="settings-val-mono">{c.apiUrl}</code>
            </Row>
          </section>

          <section className="settings-card" aria-labelledby="settings-claude">
            <div className="settings-card-hd">
              <h2 id="settings-claude">第一次連接 Claude Code</h2>
              <CopyButton text={c.claudeCommand} label="複製指令" />
            </div>
            <div className="settings-cmd">
              <p>API token 跟網頁登入分開，不會顯示在網頁上。在終端機執行下面的指令取得 token 並註冊 MCP。</p>
              <div className="settings-notice" role="note">
                <strong>執行前先注意兩件事：</strong>
                <ul>
                  {runtime === 'node' ? (
                    <li>
                      在 <strong>Nextline 原始碼目錄</strong>、同一個 <code>NEXTLINE_DATA_DIR</code> 下執行；每次執行 <code>selfhost:token</code> 都會<strong>立刻撤銷舊 agent token</strong>。
                    </li>
                  ) : (
                    <li>
                      第一行會等你貼上部署時用 <code>wrangler secret put API_TOKEN</code> 設的 token（輸入時不顯示）；所有 agent 共用這一把，換 token 要重新 <code>wrangler secret put</code>。
                    </li>
                  )}
                  <li>
                    <code>export</code> 只在目前的終端機有效；把 <code>NEXTLINE_API_TOKEN</code> 寫進 <code>~/.zshenv</code>（或你的 shell 設定檔），從別的終端機或 IDE 開 Claude Code 才讀得到，不會回 401。
                  </li>
                </ul>
              </div>
              <pre className="cmd-box" data-claude-command>{c.claudeCommand}</pre>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

function Row({ label, copy, help, children }: { label: string; copy: string | undefined; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="settings-row">
      <div className="settings-k">{label}</div>
      <div className="settings-v">
        {children}
        {help !== undefined && <span className="settings-help">{help}</span>}
      </div>
      {copy !== undefined && <CopyButton text={copy} label="複製" name={label} />}
    </div>
  );
}

function CopyButton({ text, label, name }: { text: string; label: string; name?: string }) {
  const { show } = useToast();
  return (
    <button
      type="button"
      className="nl-btn nl-btn--secondary nl-btn--sm"
      aria-label={name === undefined ? label : `複製${name}`}
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => { show({ message: '已複製到剪貼簿' }); },
          () => { show({ kind: 'error', message: '複製失敗，請手動選取文字。' }); },
        );
      }}
    >
      {label}
    </button>
  );
}
