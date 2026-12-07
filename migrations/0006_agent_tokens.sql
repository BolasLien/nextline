-- NX-227（CASA 2.3.3）：每個 agent 各自一把 token，可以單獨撤銷、可以設到期日。
-- 只存 token 的 SHA-256（hex），不存原值。撤銷是填 revoked_at，不刪列，留著看誰用過、什麼時候撤的。
-- 同一個名稱同時只能有一把沒撤銷的 token（輪替時先建新的再撤舊的，名稱要不同，例如 codex-2026-11）。
-- 新表，不動其他表。過渡期 Worker 仍接受 secret API_TOKEN（見 docs/auth.md）。
CREATE TABLE agent_tokens (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL DEFAULT 1,
  name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  token_hash   TEXT    NOT NULL UNIQUE CHECK (length(token_hash) = 64),
  created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at   TEXT,
  last_used_at TEXT,
  revoked_at   TEXT
);

CREATE UNIQUE INDEX agent_tokens_active_name ON agent_tokens (workspace_id, name) WHERE revoked_at IS NULL;
