---
trigger: always_on
description: 変更後のテスト・検証ポリシー（構文チェックだけでなく実際のブラウザテストまで必ず実行）
---

# 検証・テストの必須ルール

コードや設定を変更した際は、**構文チェック（`node --check`）やハンドラ監査（`scripts/audit_handlers.ps1`）だけで「テスト合格」と報告してはならない。**

必ず以下の **全3段階** を実行し、すべてパスしたことを確認してからユーザーへ報告すること：

1. **JS 構文チェック**: 変更した全 `.js` ファイルに対して `node --check <file>` を実行する。
2. **ハンドラ・インラインイベント監査**:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\audit_handlers.ps1
   ```
   - `Count: 0`（インライン `on*=` なし）、`Missing in ACTION_HANDLERS: 0`、`Unique window._* globals: 0` を確認する。
3. **Headless Chrome 実ブラウザテスト（必須）**:
   ```powershell
   node .\scripts\run_tests.js
   ```
   - `tests/unit_tests.html` および `tests/gas_tests.html` の両方を Headless ブラウザで実際に実行し、ともに `FAIL: 0`（終了コード `0`）であることを確認する。
   - 仕様変更によって既存テストが失敗した場合は、テストの期待値も仕様に合わせて更新し、必要に応じて新しいテストケースを追加してから再実行する。
