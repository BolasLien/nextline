import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { commonPassword } from './passwords';
import { LOGIN_HOURLY_SCHEMA } from './database';

export const SESSION_SECONDS = 12 * 60 * 60;
export const COOKIE = 'nextline_session';
export const LOGIN_PER_MINUTE = 5;
export const LOGIN_PER_HOUR = 100;
export function digest(value: string): string { return createHash('sha256').update(value).digest('hex'); }

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error); else resolve(key);
    });
  });
}

export async function passwordHash(password: string): Promise<string> {
  if (password.length < 12 || password.length > 256) throw new Error('密碼請使用 12–256 個字元。');
  if (commonPassword(password)) throw new Error('這個密碼太常見或太規律，容易被猜到，請換一個。');
  const salt = randomBytes(16).toString('hex');
  return `scrypt$131072$8$1$${salt}$${(await derive(password, salt)).toString('hex')}`;
}

// 擁有者名稱會出現在 comment 作者與變更紀錄，跟 agent 名稱同一種文字：1–64 字、不含控制字元。
export function validOwnerName(owner: string): string {
  const name = owner.trim();
  // eslint-disable-next-line no-control-regex
  if (name === '' || Array.from(name).length > 64 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error('擁有者名稱請使用 1–64 個字，不含換行等控制字元。');
  return name;
}

export class LocalAuth {
  constructor(private readonly db: DatabaseSync) {}

  configured(): boolean { return this.db.prepare('SELECT id FROM local_owner WHERE id=1').get() !== undefined; }

  async initialize(password: string, owner?: string): Promise<boolean> {
    if (this.configured()) return false;
    const name = owner === undefined ? undefined : validOwnerName(owner);
    const hash = await passwordHash(password);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const created = this.db.prepare('INSERT OR IGNORE INTO local_owner (id,password_hash) VALUES (1,?)').run(hash).changes > 0;
      if (created && name !== undefined) this.writeOwnerName(name);
      this.db.exec('COMMIT');
      return created;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  // NX-288：selfhost:init 存的擁有者名稱。舊資料庫還沒重跑 init 時沒有 local_settings，當作沒設定。
  ownerName(): string | undefined {
    if (this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='local_settings'").get() === undefined) return undefined;
    const row = this.db.prepare("SELECT value FROM local_settings WHERE key='owner_name'").get();
    return row === undefined ? undefined : String(row.value);
  }

  setOwnerName(owner: string): string {
    const name = validOwnerName(owner);
    this.writeOwnerName(name);
    return name;
  }

  private writeOwnerName(name: string): void {
    this.db.prepare("INSERT INTO local_settings (key,value) VALUES ('owner_name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(name);
  }

  async resetPassword(password: string): Promise<void> {
    const hash = await passwordHash(password);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('UPDATE local_owner SET password_hash=? WHERE id=1').run(hash);
      this.db.exec(LOGIN_HOURLY_SCHEMA);
      this.db.exec('DELETE FROM local_sessions; DELETE FROM local_login_limit; DELETE FROM local_login_hourly; COMMIT;');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  rotateToken(): string {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('UPDATE local_owner SET token_hash=? WHERE id=1').run(digest(token));
    return token;
  }

  tokenHash(): string { return String(this.db.prepare('SELECT token_hash FROM local_owner WHERE id=1').get()?.token_hash ?? ''); }

  async login(password: unknown, now = Date.now()): Promise<{ status: number; token?: string }> {
    // Deployment-wide limits: no spoofable forwarded address, bounded storage, survive restart.
    // 每分鐘 5 次（擋 scrypt 併發）＋每小時 100 次（NX-230，CASA 1.1.1 Verification 2.1）；成功也計，先記再驗。
    // 升級上來、還沒重跑 init 的資料庫沒有每小時那張表，這裡補建。
    this.db.exec(LOGIN_HOURLY_SCHEMA);
    const windows = [{ table: 'local_login_limit', max: LOGIN_PER_MINUTE, ms: 60_000 }, { table: 'local_login_hourly', max: LOGIN_PER_HOUR, ms: 3_600_000 }];
    const counts = windows.map(({ table }) => this.db.prepare(`SELECT attempts,reset_at FROM ${table} WHERE id=1`).get());
    const active = counts.map((row) => Number(row?.reset_at ?? 0) > now);
    if (windows.some(({ max }, i) => active[i] && Number(counts[i]?.attempts) >= max)) return { status: 429 };
    windows.forEach(({ table, ms }, i) => {
      this.db.prepare(`INSERT INTO ${table} VALUES (1,1,?) ON CONFLICT(id) DO UPDATE SET attempts=?,reset_at=?`).run(
        now + ms, active[i] ? Number(counts[i]?.attempts) + 1 : 1, active[i] ? Number(counts[i]?.reset_at) : now + ms,
      );
    });
    if (typeof password !== 'string' || password.length > 256) return { status: 401 };
    const hash = String(this.db.prepare('SELECT password_hash FROM local_owner WHERE id=1').get()?.password_hash ?? '');
    const [, , , , salt, key] = hash.split('$');
    if (!salt || !key) return { status: 503 };
    const derived = await derive(password, salt);
    // A password reset while scrypt runs must not mint a session for the old password.
    if (hash !== this.db.prepare('SELECT password_hash FROM local_owner WHERE id=1').get()?.password_hash || !timingSafeEqual(derived, Buffer.from(key, 'hex'))) return { status: 401 };
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('DELETE FROM local_sessions WHERE expires_at<=?').run(now);
    this.db.prepare('INSERT INTO local_sessions VALUES (?,?)').run(digest(token), now + SESSION_SECONDS * 1000);
    return { status: 200, token };
  }

  private sessionToken(request: Request): string {
    return request.headers.get('cookie')?.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? '';
  }

  authenticated(request: Request, now = Date.now()): boolean {
    const token = this.sessionToken(request);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return false;
    const session = this.db.prepare('SELECT expires_at FROM local_sessions WHERE hash=?').get(digest(token));
    return Number(session?.expires_at ?? 0) > now;
  }

  logout(request: Request): void { this.db.prepare('DELETE FROM local_sessions WHERE hash=?').run(digest(this.sessionToken(request))); }
}

export function sessionCookie(token: string, secure: boolean): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${String(token ? SESSION_SECONDS : 0)}${secure ? '; Secure' : ''}`;
}
