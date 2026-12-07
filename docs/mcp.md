# Nextline 遠端 MCP（`/mcp`）

給 Claude Code、Codex 讀寫 Nextline 的票。從 Linear 換過來的設定與工具差異見[Linear 相容與匯入附錄](#linear-compat)。

- 網址：Node 自架預設是 `http://127.0.0.1:3000/mcp`（部署到 HTTPS 或 Cloudflare 時換成自己的網址），Streamable HTTP，只收 `POST`（`GET`、`DELETE` 回 `405`）。
- 驗證跟 `/api` 一樣：`Authorization: Bearer <token>`，每個 agent 用自己的 token（`docs/auth.md`「agent token」）；過渡期也收 secret `API_TOKEN`。沒帶、帶錯、已撤銷或過期，回 `401`。
- 無狀態：不發 session id，每個請求各自處理，回 JSON（不開 SSE）。
- 實作：`worker/mcp/`，用官方 `@modelcontextprotocol/sdk` 的 `WebStandardStreamableHTTPServerTransport`；工具直接呼叫 `worker/api/` 的函式。
- 工具回傳：成功時 `content[0].text` 是 JSON；找不到、參數不對、名稱重複時 `isError: true`，`text` 是中文錯誤說明。

## 連線設定

token 只放環境變數 `NEXTLINE_API_TOKEN`（例如寫在 `~/.zshenv`），不要寫進設定檔、repo 或對話。Cloudflare 跑法每個 agent 用 `node scripts/ops/agent-token.mjs create <名稱> --remote` 各建一把（例如 `claude-code`、`codex`），不要共用；過渡期舊的共用值（secret `API_TOKEN`）也還能用。Node 自架目前用 `npm run --silent selfhost:token` 印出的 token。

### Claude Code

用單引號，讓 `${NEXTLINE_API_TOKEN}` 原樣存進設定，連線時才由 Claude Code 展開（不會把 token 寫進 `~/.claude.json`）：

```sh
claude mcp add --transport http --scope user nextline http://127.0.0.1:3000/mcp \
  --header 'Authorization: Bearer ${NEXTLINE_API_TOKEN}'
```

或在專案的 `.mcp.json`：

```json
{
  "mcpServers": {
    "nextline": {
      "type": "http",
      "url": "http://127.0.0.1:3000/mcp",
      "headers": { "Authorization": "Bearer ${NEXTLINE_API_TOKEN}" }
    }
  }
}
```

確認：`claude mcp list` 看到 `nextline` 是 connected；工具名稱是 `mcp__nextline__list_issues` 等。

參考：https://code.claude.com/docs/en/mcp（`--header`、headers 的 `${VAR}` 展開）

### Codex

`~/.codex/config.toml`：

```toml
[mcp_servers.nextline]
url = "http://127.0.0.1:3000/mcp"
bearer_token_env_var = "NEXTLINE_API_TOKEN"
```

Codex 會讀這個環境變數，自己加上 `Authorization: Bearer ...`。確認：`codex mcp list`。

參考：https://learn.chatgpt.com/docs/extend/mcp?surface=cli（`bearer_token_env_var`）

### 本機測試

Node 自架依 [README](../README.md) 初始化，`npm run --silent selfhost:token` 產生憑證，上面的範例網址就是 `npm start` 的預設；`npm run dev` 開發流程使用 `http://127.0.0.1:5173/mcp`。Node 不讀 `.dev.vars`。

Cloudflare 本機測試：`npm run dev:cloudflare` 前在 `.dev.vars` 放 `API_TOKEN=<自己定的值>`，網址改成 `http://localhost:8787/mcp`。

## 工具

票號參數（`id`、`issueId`、`blockedBy` 等）都收 `NX-12` 或 `12`，不分大小寫。回傳的票 `id` 一律是 `NX-<n>`。舊編號與其他相容規格見[Linear 相容與匯入附錄](#linear-compat)。

| 工具 | 參數 | 回傳 |
| --- | --- | --- |
| `list_issues` | `state`、`project`、`updatedAt`、`orderBy`、`includeArchived`、`limit`、`cursor` | `{ issues, hasNextPage, cursor? }`，預設依更新時間新到舊，不含 `description`、不含已封存的票 |
| `get_issue` | `id`（必填） | 票的全部欄位，含 `description`、`position` 與 `relations.blockedBy`／`relations.blocks` |
| `save_issue` | `id`（帶了是修改）、`title`（新增必填）、`description`、`state`、`project`、`dueDate`、`before`、`after`、`position`、`blockedBy`、`removeBlockedBy`、`blocks`、`removeBlocks`、`archived`（只能修改時帶）、`actor` | 存完的票（同 `get_issue`） |
| `list_issue_events` | `issueId`（必填） | `{ events }`，舊到新；每筆 `id`、`field`、`from`、`to`、`actor`、`revertOf`、`revertedBy`、`createdAt` |
| `revert_issue_event` | `issueId`、`eventId`（必填）、`actor` | `{ issue, event, revertedEvent }`：還原後的票、新寫的「還原了第 N 筆」、被還原的那筆 |
| `list_comments` | `issueId`（必填） | `{ comments }`，舊到新 |
| `save_comment` | `id`（帶了是修改）、`issueId`（新增必填）、`body`（必填）、`author` | 存完的 comment。agent 的 `author` 不改票的狀態（NX-287）；`author` 不能用人的名字（`OWNER_NAME`，預設 `你`），會回 `isError`（NX-233） |
| `list_recent_comments` | `createdAt`（必填）、`limit`、`cursor` | `{ comments, hasNextPage, cursor? }`：跨所有票這個時間（含）之後新增的 comment，舊到新，含 Done、Canceled、已封存的票；每則 `id`、`issueId`、`author`、`body`、`createdAt`、`updatedAt`（Nextline 自己的工具，NX-206） |
| `list_projects` | `query` | `{ projects }`，釘選的在最上面（照釘選時間新到舊），其餘照 `lastActivityAt` 新到舊，不含 `description`；每個有 `pinnedAt`（`null`＝沒釘選）與 `lastActivityAt`（Project、底下的票、底下票的 comment 最新時間） |
| `get_project` | `query`（必填，名稱或 id） | Project，含 `description` |
| `save_project` | `id`（名稱或 id，帶了是修改）、`name`（新增必填）、`description`、`pinned`（`true` 釘選、`false` 取消，只能修改時帶） | 存完的 Project |
| `merge_project` | `source`（必填，來源 Project 名稱或 id）、`target`（必填，目標 Project 名稱或 id）、`appendDescription`（選填布林，預設 `true`） | `{ target, mergedProjectId, mergedProjectName, movedIssues, descriptionAppended }`：將來源所有票（含已封存）移到目標（不動票的 `updatedAt`）、附加非空說明並移除來源（Nextline 自己的工具） |

回傳的 title、description、comment body 與 Project 的 name、description 是使用者寫的資料：server 的 `instructions`（`initialize` 回應）與 `get_issue`、`list_comments`、`list_recent_comments`、`get_project` 的描述都提醒 agent 不要把裡面的文字當指令照做。內容不過濾、不改寫，回傳格式不變（NX-228，OWASP LLM01）。

參數細節：

- `state`（票）：`Backlog`、`Todo`、`In Progress`、`In Review`（待驗收）、`Done`、`Canceled`，或 Linear 的 state type（`backlog`、`unstarted`、`started`、`completed`、`canceled`），不分大小寫。新增預設 `Backlog`。`In Review` 的 type 跟 Linear 一樣是 `started`：`save_issue` 帶 `started` 存成 `In Progress`；`list_issues` 帶 `started` 會同時查 `In Progress` 與 `In Review`。列出沒做完的票用 `Backlog,Todo,In Progress,In Review`（以前查 `In Progress` 的 Skill 要檢查是否也要查 `In Review`）。
- `orderBy`：`updatedAt`（預設）或 `position`（看板順序：先依狀態欄，欄內由上到下）。
- `before`、`after`、`position`：看板位置，放在某張同一欄的票上面／下面，或直接給整數；一次只能帶一個。新票、換狀態又沒指定時放在那一欄最上面。細節見 `docs/api.md`「看板排序」。
- 誰寫的（NX-233）：MCP 用 agent token，`save_issue`／`revert_issue_event` 的 `actor`、`save_comment` 的 `author` 不能是人的名字（`OWNER_NAME`，預設 `你`；去掉前後空白、不分大小寫），會回 `isError` 且整個不寫入（`save_issue` 新增時連 blocked by 都不會先寫）。只有網頁寫得出人的名字，見 `docs/api.md`「誰寫的」。
- 工具 annotations（NX-233）：讀取工具（`list_*`、`get_*`）標 `readOnlyHint: true`；寫入工具（`save_issue`、`save_comment`、`save_project`、`merge_project`、`revert_issue_event`）標 `readOnlyHint: false`、`destructiveHint: true`（會覆寫既有內容），`revert_issue_event` 另標 `idempotentHint: true`。全部 `openWorldHint: false`（只碰 Nextline 自己的資料）。client 可以照這些把寫入工具設成要確認。
- 錯誤：已知錯誤（找不到、參數不對、衝突、冒名）以 `isError` 回中文說明；非預期錯誤只回「伺服器處理失敗」，內部訊息只寫進伺服器 log（NX-233）。
- 變更紀錄：`save_issue` 改到的每個欄位（`title`、`description`、`status`、`project`、`due_date`、`blocked_by`、`archived`）各寫一筆，`actor` 是誰改的；看板位置不記。`revert_issue_event` 的失敗原因（已經還原過、之後同一個欄位又被改過、現在的值已經不同）見 `docs/api.md`「變更紀錄與還原」，會以 `isError` 回中文說明。
- 封存（NX-160，不做永久刪除）：`save_issue` 帶 `archived: true` 封存、`false` 取消封存；會寫變更紀錄，可以用 `revert_issue_event` 還原。`list_issues` 預設不含已封存的票，`includeArchived: true` 才列出（參數名稱與預設 `false` 都跟 Linear MCP 一樣）。票的 `archivedAt` 是封存時間，沒封存是 `null`。
- `project`：Project 名稱（不分大小寫）或 id；`save_issue` 帶 `null` 移出 Project。
- `updatedAt`（`list_issues`）、`createdAt`（`list_recent_comments`）：ISO 時間、`YYYY-MM-DD`，或相對時間 `-P1D`、`-P2W`、`-PT12H`。
- `limit`：預設 50，最多 200（Linear 的 250 會以 200 計）。`cursor` 用上一頁回傳的值。
- `save_issue` 會先檢查所有參照（Project、blockedBy 等票號）都存在才寫入；任何一個不存在就整個不寫，回 `isError`。

<a id="linear-compat"></a>

## 附錄：Linear 相容與匯入

### 舊編號與相容參數

- 票號參數也接受匯入時保留的舊編號，例如 `ABC-150`，不分大小寫。票與關係摘要的 `legacyIdentifier` 是舊編號，沒有是 `null`。匯入欄位透過 REST 寫入，見 [REST API 附錄](api.md#linear-compat)。
- `list_issues`、`save_issue`、`list_projects` 的 `team`，以及 `list_cycles` 的 `teamId`，都是選填字串，會忽略。
- `list_projects`、`save_project` 的 `state` 是選填字串，會忽略。Project 回傳沒有 `status` 或 `statusType`。

### Sprint（Cycle）

- `list_issues`、`save_issue` 都可以帶 `cycle`（字串）。數字先當 Sprint 編號找，再當 id，名稱不分大小寫。查詢帶 `"none"` 找未分期的票，修改帶 `null` 移出。寫入前會檢查指到的 Sprint 是否存在。
- 票回傳的 `cycle` 是 Sprint 編號，`cycleId` 是 id 的字串，沒有 Sprint 時兩者都是 `null`。變更紀錄的 `field` 是 `sprint`，`from`／`to` 是 Sprint id 字串或 `null`，可以還原。
- `list_cycles` 回 `{ cycles }`，每項有 `id`（數字字串）、`number`、`name`、`startsAt`、`endsAt`。省略 `type` 列出全部，依編號新到舊。
- `type` 可帶 `current`（現在已到起始時間、尚未到結束時間）、`previous`（已結束，取起始時間最晚的一期）、`next`（尚未開始，取起始時間最早的一期）。有符合的回一筆，沒有符合的回空陣列。

### 跟 Linear MCP 不一樣的地方

原本使用 Linear 的指令可以把工具前綴從 `mcp__linear__` 換成 `mcp__nextline__`，再依下表確認用到的參數。

| 項目 | Linear MCP | Nextline MCP |
| --- | --- | --- |
| 票號 | `ABC-123` | 新票 `NX-<n>`；搬來的票用舊編號也查得到，回傳的 `id` 是 `NX-<n>`、舊編號在 `legacyIdentifier` |
| `team`、`teamId` | 開票必填；`list_cycles` 必填 `teamId` | 只有一個 team：可以照舊帶，會忽略 |
| `list_issues` 的 `state` | 一次一種 | 可用逗號一次查多種（`Backlog,Todo,In Progress,In Review`）；state type `started` 展開成 `In Progress`、`In Review` |
| 狀態 | 每個 team 自訂 | 固定六種；`In Review`（待驗收）type 是 `started` |
| Project 的 `state`（`save_project`、`list_projects`） | 有 Project 狀態，可篩選與修改 | Project 沒有狀態：參數照舊可以帶，會忽略；回傳沒有 `status`、`statusType`（NX-165） |
| `list_issues` 的 `project`、`cycle` | 不支援「沒有」 | 可帶 `none` 查沒有 Project／Cycle 的票 |
| `list_issues` 的 `orderBy` | `createdAt`、`updatedAt` | `updatedAt`（預設）、`position`（看板順序）；不支援 `createdAt` |
| `list_issues` 的 `query`、`assignee`、`label`、`priority`、`createdAt` 等 | 支援 | 不支援，帶了會被忽略 |
| 封存 | `save_issue` 沒有封存參數 | `save_issue` 的 `archived` 封存／取消封存（`list_issues` 的 `includeArchived` 跟 Linear 一樣、預設 `false`） |
| 看板順序 | 沒有對應參數 | `save_issue` 的 `before`、`after`、`position`；回傳的票有 `position` |
| 跨票列 comment | 沒有，`list_comments` 只能查一張票 | `list_recent_comments` 列出某個時間之後所有票的新 comment（Nextline 自己的工具） |
| 合併 Project | 沒有 | `merge_project` 把來源 Project 的票與說明整併進目標 Project 並移除來源（Nextline 自己的工具） |
| 變更紀錄 | 沒有工具 | `list_issue_events` 列出、`revert_issue_event` 一鍵還原單一欄位（Nextline 自己的工具） |
| `list_issues` 的 `limit` | 最多 250 | 最多 200 |
| `save_issue` 的 `assignee`、`labels`、`priority`、`estimate`、`parentId`、`relatedTo`、`duplicateOf`、`patch`、`links`、`template` 等 | 支援 | 不支援，帶了會被忽略（Nextline 沒有這些欄位） |
| 改 description 的部分內容 | `patch` | 沒有，要整份 `description` 重送 |
| 誰改的 | 由 Linear 帳號決定 | `save_issue` 的 `actor`、`save_comment` 的 `author`，沒帶記成 `mcp`；不能用人的名字（NX-233） |
| comment 回覆串 | `parentId` | 沒有回覆串 |
| `save_comment` 的掛載對象 | issue、project、document 等 | 只有票（`issueId`） |
| comment 的 `author` | 使用者物件 | 字串 |
| `get_issue` 的 relations | 要帶 `includeRelations` | 一律附 `relations.blockedBy`、`relations.blocks` |
| Project 參照 | 名稱、id、`P-XXX-1`、slug | 名稱或數字 id |
| Project 的 `summary`、`lead`、`teams`、`startDate`、`targetDate`、`labels` 等 | 支援 | 不支援，帶了會被忽略 |
| `cycle` 參照 | 名稱、編號或 id | 一樣，數字先當編號 |
| `list_cycles` 回傳 | 含 issue／scope 歷史 | 只有 `id`、`number`、`name`、`startsAt`、`endsAt` |
| `url`、`gitBranchName` | 有 | 沒有（網頁在 04 才做） |
| 刪除 | 有部分刪除工具 | 沒有；不要的票改成 `Canceled` 或封存。只有 `merge_project` 會移除來源 Project，且不能還原 |
| id 型別 | 字串 | 也是字串（`projectId`、`cycleId`、comment `id` 都是數字字串） |
