import { describe, expect, it } from 'vitest';
import { connection } from './connection';

describe('connection（連線與設定頁的網址與指令，NX-286）', () => {
  it('MCP、REST API 網址用目前網站的 origin，結尾斜線不重複', () => {
    const c = connection('http://localhost:3000/', 'node');
    expect(c.mcpUrl).toBe('http://localhost:3000/mcp');
    expect(c.apiUrl).toBe('http://localhost:3000/api');
  });

  it('Node 自架用 selfhost:token，Cloudflare 在終端機貼上 API_TOKEN secret（不回顯）', () => {
    expect(connection('http://127.0.0.1:3000', 'node').tokenLine).toContain('npm run --silent selfhost:token');
    const cf = connection('https://nextline.example.workers.dev', 'cloudflare');
    expect(cf.tokenLine).toContain('read -rs NEXTLINE_API_TOKEN');
    expect(cf.tokenLine).toContain('wrangler secret put API_TOKEN');
    expect(cf.tokenLine).not.toContain('agent-token');
    expect(cf.claudeCommand).toContain('nextline https://nextline.example.workers.dev/mcp');
  });

  it('註冊指令的 token 用單引號留給 Claude Code 展開，不含任何 token 原值', () => {
    const { claudeCommand } = connection('http://localhost:3000', 'node');
    expect(claudeCommand).toContain("--header 'Authorization: Bearer ${NEXTLINE_API_TOKEN}'");
    expect(claudeCommand.split('\n')).toHaveLength(4);
  });
});
