# Nextline

[![CI](https://github.com/BolasLien/nextline/actions/workflows/ci.yml/badge.svg)](https://github.com/BolasLien/nextline/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.22%2B%20%7C%2024.7%2B-339933.svg)](.nvmrc)

**給「一個人＋多個 AI Agent」協作的開源任務看板。**

人在網頁上開票、拖拉、驗收；Claude Code、Codex 等 Agent 透過遠端 MCP 或 REST API 讀票、寫 comment、更新狀態，兩邊共用同一份即時資料（介面為繁體中文）。

[完整文件與官網](https://bolaslien.github.io/nextline/) · [MCP 文件](docs/mcp.md) · [REST API](docs/api.md) · [自架維運指南](docs/self-host.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/board-dark.jpg">
  <source media="(prefers-color-scheme: light)" srcset="docs/images/board-light.jpg">
  <img alt="Nextline 看板：Todo、In Progress、待驗收、Done 四欄，卡片上顯示 agent 回報的下一步" src="docs/images/board-light.jpg">
</picture>

## 核心特色

- **看板與完整追蹤**：支援 Backlog／Todo／In Progress／待驗收／Done 看板、Project 分組、`Cmd+K` 指令面板，以及每筆變更紀錄與一鍵還原。
- **專為 Agent 設計的介面**：內建 Streamable HTTP MCP（工具與參數相容 Linear MCP 習慣）與 REST API，並附 [Agent 協作規範範本](docs/agents-template.md)。
- **雙環境共用核心**：可直接使用 **Node + SQLite** 本機自架（不需 Cloudflare 帳號或 Wrangler），也可部署至 **Cloudflare Workers + D1**。
- **人與 Agent 權責分離**：網頁擁有者與 Agent 使用獨立憑證；Agent 無法冒用擁有者名稱，確保「待驗收 → Todo」的回饋只能由真人操作。

> **適用邊界**：Nextline 專為單一使用者與其 AI Agent 團隊設計，不提供公開註冊、多人帳號或個別 Agent 權限隔離。

## 快速開始（本機 Node + SQLite）

需求：Node.js **22.22+（22.x）** 或 **24.7+（24.x）**（repo 內含 `.nvmrc`）。

```sh
git clone https://github.com/BolasLien/nextline.git
cd nextline
npm ci
npm run build
export NEXTLINE_DATA_DIR="$HOME/.local/share/nextline"
npm run selfhost:init
npm start
```

1. 執行 `selfhost:init` 時會在終端機設定**擁有者名稱**（預設「你」）與**登入密碼**（12–256 字元，不回顯）。
2. 啟動後開啟 **http://127.0.0.1:3000**（或 `http://localhost:3000`）登入即可使用。
3. SQLite 資料庫存於 `$NEXTLINE_DATA_DIR/nextline.sqlite`（與程式碼分離，預設權限目錄 `0700`、DB `0600`）。

## 連接 AI Agent（MCP / REST API）

在同一個專案目錄與相同 `NEXTLINE_DATA_DIR` 下產生 Agent Token（與網頁登入密碼分開，僅顯示一次；重新產生會立刻撤銷舊 Token）：

```sh
export NEXTLINE_API_TOKEN="$(npm run --silent selfhost:token)"
curl -H "Authorization: Bearer $NEXTLINE_API_TOKEN" http://127.0.0.1:3000/api/issues
```

### MCP 連線範例（Codex）

MCP 端點為 `http://127.0.0.1:3000/mcp`（Streamable HTTP，使用 `Authorization: Bearer <token>`）：

```toml
[mcp_servers.nextline_local]
url = "http://127.0.0.1:3000/mcp"
bearer_token_env_var = "NEXTLINE_API_TOKEN"
```

其他 Client（Claude Code 等）設定方式與完整工具列表見 [MCP 文件](docs/mcp.md)。想讓 Agent 統一用相同格式開票與回報，可將 [協作規範範本](docs/agents-template.md) 放進專案的 `AGENTS.md` 或 `CLAUDE.md`。

## 本機開發與測試

完成初次建置與 `selfhost:init` 後，可用單一指令同時啟動 Node 後端（`3000`）與 Vite 前端（`5173`）：

```sh
npm run dev       # 開啟 http://127.0.0.1:5173
npm run verify    # 執行 typecheck、ESLint、Vitest 與 D1／SQLite 核心測試
npm run build     # 正式建置
```

Cloudflare Workers 開發模式使用 `npm run dev:cloudflare`（詳見 [驗證與部署文件](docs/auth.md)）。

## 文件導覽

| 主題 | 文件 |
| :--- | :--- |
| 官網與完整使用指南 | [bolaslien.github.io/nextline](https://bolaslien.github.io/nextline/)（原始檔在 `site/`） |
| MCP 設定與工具參考 | [docs/mcp.md](docs/mcp.md) |
| REST API 參考 | [docs/api.md](docs/api.md) |
| Agent 協作規範範本 | [docs/agents-template.md](docs/agents-template.md) |
| HTTPS 反向代理（Caddy）、備份、還原與更新 | [docs/self-host.md](docs/self-host.md) |
| 認證架構、密碼重設與 Cloudflare Workers 部署 | [docs/auth.md](docs/auth.md) |
| 自架環境驗證紀錄 | [docs/self-host-validation.md](docs/self-host-validation.md) |

## 安全、貢獻與變更紀錄

- **安全回報**：發現潛在漏洞請參閱 [SECURITY.md](SECURITY.md)，透過 GitHub Private Vulnerability Reporting 私密通報，請勿公開開 Issue。
- **參與貢獻**：歡迎回報問題與提交 PR，請先閱讀 [CONTRIBUTING.md](CONTRIBUTING.md)。
- **版本紀錄**：詳見 [CHANGELOG.md](CHANGELOG.md)。

## 授權

採用 [Apache License 2.0](LICENSE) 授權。Copyright 2026 Bolas Lien.
