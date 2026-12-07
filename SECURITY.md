# 安全政策

## 支援的版本

Nextline 還沒有正式發行版，只維護 `main` 分支。安全修正會直接進 `main`，請自架的人更新到最新的 `main`。

## 回報漏洞

請**不要**在公開的 Issue、Pull Request 或討論區回報安全漏洞。

請用 GitHub 的私密回報：到 [Security → Report a vulnerability](https://github.com/BolasLien/nextline/security/advisories/new) 開一份草稿，只有維護者看得到。

回報時請盡量附上：

- 受影響的部分（例如 `/api`、`/mcp`、網頁、Node 自架或 Cloudflare Workers 跑法）與 commit
- 重現步驟或最小的 PoC
- 可能的影響（讀到別人的資料、繞過登入、執行程式碼等）

## 處理方式

- 收到後 7 天內回覆，確認是否成立。
- 成立的漏洞會在私密的 Security Advisory 裡修正，修好後公開說明並標註回報者（不想具名請告知）。
- 這是個人維護的專案，沒有漏洞獎金。

## 範圍

範圍是本 repo 的程式碼：Worker、Node 自架入口、共用核心、API、MCP 與網頁。你自己的部署設定（Cloudflare Access、反向代理、token 保管）不在範圍內，但歡迎告訴我們文件哪裡容易讓人設錯。
