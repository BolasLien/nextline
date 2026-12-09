# 變更紀錄

未發行的變更先記在最上方。整理版本時加上日期及版本號或 commit SHA，並標明需要採取的升級步驟，例如資料庫遷移或憑證設定變更。

## 未發行

### 安全性與 CI

- 將 CI 與 GitHub Pages 工作流程的 Action 鎖定到完整 commit SHA，並將 Pages 寫入與 OIDC 權限限於部署工作。
- 新增私密漏洞回報說明與 Dependabot 版本更新設定。PR 和推送至 `main` 時會執行 `npm run verify`。

### 文件

- 新增貢獻指引與變更紀錄。

## 2026-11-20 · 公開版起始基線（`0969839`）

- 提供任務看板、票詳細與變更紀錄，並支援透過 REST API 或遠端 MCP 協作。
- 支援 Node＋SQLite 自架與 Cloudflare Workers＋D1 部署。
