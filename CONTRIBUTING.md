# 參與貢獻

歡迎開 GitHub Issue 回報錯誤、指出文件缺漏，或分享自架與使用時遇到的問題。也歡迎提交修正錯誤、改善文件或補上測試的 Pull Request（PR）。新功能或較大的改動，請先開 Issue 說明使用情境，方便一起討論範圍。

## 回報問題

- 附上 Nextline 的版本或 commit SHA、部署方式（Node 或 Cloudflare Workers）及相關環境資訊，例如 Node 或瀏覽器版本。
- 說明重現步驟、預期結果和實際結果。有相關日誌或截圖時，請先遮蔽 token、密碼及私人資料。
- 安全漏洞請依 [安全政策](SECURITY.md) 私密回報。

## 提交 PR

- 依 [README 的開發說明](README.md#本機開發與測試) 準備環境，執行 `npm ci` 安裝依賴。
- 送出前請確認 `npm run verify` 通過。PR 內請說明改動原因、驗證方式，並附上相關 Issue（如有）。
