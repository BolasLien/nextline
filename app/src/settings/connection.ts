// 「連線與設定」頁（NX-286）要顯示的連線資訊：MCP／REST API 網址都是目前這個網站的網址，
// 取得 token 的指令看部署方式（Node 自架 `selfhost:token`；Cloudflare 每個 agent 各一把 `agent-token.mjs`，docs/auth.md）。
// 這裡只組字串，不碰 token：token 原值只會出現在使用者自己的終端機。
export type Runtime = 'node' | 'cloudflare';

export interface Connection {
  mcpUrl: string;
  apiUrl: string;
  // 產生 token 並放進環境變數的那一行
  tokenLine: string;
  // 整段可複製的指令（產生 token → 註冊 MCP）
  claudeCommand: string;
}

export function connection(origin: string, runtime: Runtime): Connection {
  const base = origin.replace(/\/+$/, '');
  const mcpUrl = `${base}/mcp`;
  const tokenLine =
    runtime === 'node'
      ? 'export NEXTLINE_API_TOKEN="$(npm run --silent selfhost:token)"'
      : 'export NEXTLINE_API_TOKEN="$(node scripts/ops/agent-token.mjs create claude-code --remote)"';
  // 單引號讓 ${NEXTLINE_API_TOKEN} 原樣存進 Claude Code 設定，連線時才展開（docs/mcp.md）
  const claudeCommand = [
    tokenLine,
    'claude mcp add --transport http --scope user \\',
    `  nextline ${mcpUrl} \\`,
    "  --header 'Authorization: Bearer ${NEXTLINE_API_TOKEN}'",
  ].join('\n');
  return { mcpUrl, apiUrl: `${base}/api`, tokenLine, claudeCommand };
}
