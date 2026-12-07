// NX-227：管理每個 agent 各自的 token（docs/auth.md「agent token」）。透過 wrangler d1 execute 改 D1 的 agent_tokens。
//
//   node scripts/ops/agent-token.mjs create <名稱> [--days 90] [--remote]   新增一把，token 原值只印這一次（stdout）
//   node scripts/ops/agent-token.mjs list [--remote]                        列出名稱、建立／到期／最後使用／撤銷時間（不含 token）
//   node scripts/ops/agent-token.mjs revoke <名稱> [--remote]               撤銷這個名稱目前有效的那一把
//
// 預設打本機 D1（--local）；加 --remote 才改正式站，要先 npx wrangler login。
// DB 只存 SHA-256；名稱只收小寫英數與 -，日期由本程式產生，所以 SQL 裡沒有外來字串。
import { createHash, randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const DEFAULT_DAYS = 90;
export const MAX_DAYS = 365;
const NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function sha256Hex(text) {
  return createHash('sha256').update(text).digest('hex');
}

export function checkName(name) {
  if (typeof name !== 'string' || !NAME.test(name)) throw new Error('名稱只能用小寫英數與 -，1–40 字，例如 claude-code、codex。');
  return name;
}

export function checkDays(days) {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS) throw new Error(`--days 要是 1–${String(MAX_DAYS)} 的整數。`);
  return days;
}

// 回傳新 token 原值與要執行的 SQL；token 本身不進 SQL。
export function createSql(name, days = DEFAULT_DAYS, now = new Date()) {
  checkName(name);
  checkDays(days);
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(now.getTime() + days * 86_400_000).toISOString();
  const sql = `INSERT INTO agent_tokens (name, token_hash, created_at, expires_at) VALUES ('${name}', '${sha256Hex(token)}', '${now.toISOString()}', '${expires}')`;
  return { token, expires, sql };
}

export function revokeSql(name, now = new Date()) {
  checkName(name);
  return `UPDATE agent_tokens SET revoked_at = '${now.toISOString()}' WHERE name = '${name}' AND revoked_at IS NULL RETURNING id`;
}

export const LIST_SQL = 'SELECT id, name, created_at, expires_at, last_used_at, revoked_at FROM agent_tokens ORDER BY revoked_at IS NOT NULL, name, id';

function d1(sql, remote) {
  const args = ['wrangler', 'd1', 'execute', 'nextline', remote ? '--remote' : '--local', '--json', '--command', sql];
  const result = spawnSync('npx', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  if (result.status !== 0) throw new Error('wrangler d1 execute 失敗（上面是 wrangler 的訊息）。');
  const parsed = JSON.parse(result.stdout);
  return Array.isArray(parsed) ? parsed[0] : parsed;
}

function main(argv) {
  const [command, name] = argv;
  const remote = argv.includes('--remote');
  const daysAt = argv.indexOf('--days');
  const days = daysAt === -1 ? DEFAULT_DAYS : checkDays(Number(argv[daysAt + 1]));
  const where = remote ? '正式站 D1' : '本機 D1';
  if (command === 'create') {
    const { token, expires, sql } = createSql(name, days);
    d1(sql, remote);
    console.error(`已在${where}新增 ${name}，${expires} 到期。下面這行是 token，只會顯示這一次：`);
    process.stdout.write(token + '\n');
  } else if (command === 'list') {
    console.table(d1(LIST_SQL, remote).results);
  } else if (command === 'revoke') {
    const changes = d1(revokeSql(name), remote).results?.length ?? 0;
    if (changes === 0) throw new Error(`${where}沒有名稱是 ${name} 的有效 token。`);
    console.error(`已撤銷${where}的 ${name}，下一個請求起回 401。`);
  } else {
    throw new Error('用法：create <名稱> [--days 90] [--remote] | list [--remote] | revoke <名稱> [--remote]');
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : '操作失敗。');
    process.exitCode = 1;
  }
}
