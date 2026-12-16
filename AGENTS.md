# 開発・テスト規約 (AGENTS.md)

このリポジトリ（らくらく営農日誌 Next）で変更を行った際は、**構文チェックだけで完了とせず、必ず実際のブラウザテストスイートまで実行して確認する**ことを必須ルールとします。

## 変更後の必須検証コマンド

1. **ハンドラ・インラインイベント監査**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\audit_handlers.ps1
   ```
2. **Headless ブラウザによる単体・GASテスト全件実行**
   ```powershell
   node .\scripts\run_tests.js
   ```
   - `tests/unit_tests.html` と `tests/gas_tests.html` をローカル HTTP サーバー経由で実行し、ともに `FAIL: 0` になることを確認してください。
   - 仕様変更により既存テストが不整合になった場合は、`tests/` 側のアサーションも更新した上で再テストしてください。
