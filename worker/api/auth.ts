import type { Database } from '../core/database';
import { errorResponse, json } from './http';

// /api/*、/mcp 的 token 驗證（docs/auth.md）：Authorization: Bearer <token>。
// 1. 先查 agent_tokens（NX-227）：每個 agent 各自一把，DB 只存 SHA-256；撤銷（revoked_at）或過期（expires_at）就拒絕。
// 2. 過渡期：查不到時再比對 secret API_TOKEN（Node 自架是 API_TOKEN_SHA256）。全部 agent 換好後刪掉 secret 就停用。
// 都沒有設定時一律拒絕，不會變成不驗證。

export interface TokenEnv {
  DB: Database;
  API_TOKEN?: string;
  API_TOKEN_SHA256?: string;
}

export interface TokenRouteEnv extends TokenEnv {
  INVALID_TOKEN_LIMITER?: {
    limit(options: { key: string }): Promise<{ success: boolean }>;
  };
}

export async function authorizeToken(request: Request, env: TokenRouteEnv): Promise<Response | null> {
  if (await hasValidToken(request, env)) return null;

  if (env.INVALID_TOKEN_LIMITER) {
    // 用 Cloudflare 提供的來源 IP，兩個入口共用額度。沒有 IP 時共用一個桶。
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const { success } = await env.INVALID_TOKEN_LIMITER.limit({ key: `nextline:${ip}` });
    if (!success) return errorResponse(429, '驗證失敗次數過多，請稍後再試。');
  }
  return json({ error: '需要有效的 token（Authorization: Bearer <token>）' }, 401, {
    'WWW-Authenticate': 'Bearer',
  });
}

// last_used_at 最多每分鐘寫一次，不讓每個請求都多一次 D1 寫入。
const TOUCH_INTERVAL_MS = 60_000;

export async function hasValidToken(request: Request, env: TokenEnv, now = new Date()): Promise<boolean> {
  const header = request.headers.get('Authorization') ?? '';
  const token = /^Bearer\s+(\S+)\s*$/i.exec(header)?.[1];
  if (token === undefined) return false;
  const hash = await sha256(token);
  if (await isActiveAgentToken(env.DB, toHex(hash), now)) return true;
  return matchesLegacyToken(hash, env.API_TOKEN, env.API_TOKEN_SHA256);
}

async function isActiveAgentToken(db: Database, hash: string, now: Date): Promise<boolean> {
  const at = now.toISOString();
  let row: { id: number } | null;
  try {
    row = await db
      .prepare('SELECT id FROM agent_tokens WHERE token_hash = ? AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?)')
      .bind(hash, at)
      .first<{ id: number }>();
  } catch {
    // 遠端還沒套用 0006 時（先部署、後 migration），不要讓所有 agent 一起 500；退回過渡期的 API_TOKEN。
    return false;
  }
  if (row === null) return false;
  try {
    await db
      .prepare('UPDATE agent_tokens SET last_used_at = ? WHERE id = ? AND (last_used_at IS NULL OR last_used_at < ?)')
      .bind(at, row.id, new Date(now.getTime() - TOUCH_INTERVAL_MS).toISOString())
      .run();
  } catch {
    // 只是紀錄，寫不進去不影響驗證結果。
  }
  return true;
}

// 先各自取 SHA-256 再逐位元比較：長度固定，比較時間不受內容影響。
async function matchesLegacyToken(hash: Uint8Array, expected: string | undefined, expectedSha256: string | undefined): Promise<boolean> {
  if (!expected && !expectedSha256) return false;
  const b = expectedSha256 === undefined ? await sha256(expected ?? '') : Uint8Array.from(expectedSha256.match(/.{2}/g) ?? [], (v) => parseInt(v, 16));
  if (hash.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < hash.length; i++) {
    diff |= (hash[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
