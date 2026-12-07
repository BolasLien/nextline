// 「人」的名字（NX-244）：網頁上的 comment 作者、移票紀錄的 actor 都用這個名字；
// 只有這個名字在待驗收的票寫 comment 才會把票交回 agent（issues.ts 的 handBackToAgent）。
// Worker 用 wrangler vars `OWNER_NAME`，Node 自架用環境變數 `NEXTLINE_OWNER_NAME`；沒設定就是預設值。
// 前端從 GET /app-api/owner 拿（app/src/owner/owner.ts）。
import { HttpError } from './http';

// 公開版預設用中性的「你」；自己架的人設成自己的名字。
export const DEFAULT_OWNER_NAME = '你';

export interface OwnerEnv {
  OWNER_NAME?: string | undefined;
}

export function ownerName(env: OwnerEnv): string {
  const name = env.OWNER_NAME?.trim();
  return name === undefined || name === '' ? DEFAULT_OWNER_NAME : name;
}

// ---- 寫入身分（NX-233）----
// author／actor 原本是自由文字，拿 agent token 寫 author 成 owner 的名字就能冒名觸發「回覆就交回 Todo」。
// 現在由入口決定身分：
// - 'owner'：/app-api（網頁登入的人）。author／actor 一律由伺服器設成 owner，不看請求帶什麼。
// - 'agent'：/api、/mcp（Bearer token）。照請求的名字（沒帶就用預設 api／mcp），
//   但名字跟 owner 一樣（去掉前後空白、不分大小寫）時回 403，不寫入（決定拒絕、不改標代寫）。
export interface Writer {
  owner: string;
  role: 'owner' | 'agent';
}

export function agentWriter(owner: string): Writer {
  return { owner, role: 'agent' };
}

export function ownerWriter(owner: string): Writer {
  return { owner, role: 'owner' };
}

// 寫進 comment author 或變更紀錄 actor 的名字。
export function writerName(writer: Writer, claimed: string | undefined, fallback: string): string {
  if (writer.role === 'owner') return writer.owner;
  const name = claimed?.trim() || fallback;
  if (name.toLowerCase() === writer.owner.trim().toLowerCase()) {
    throw new HttpError(403, `${writer.owner} 的名字只能從網頁登入使用；agent 請用自己的名稱（例如「<repo 名> agent」）`);
  }
  return name;
}
