# SEKONO CAD 開発ルール

日本の土木・外構工事向けブラウザ2D CAD。将来は業務管理システム「セコノ」と連携し、図面 → 数量 → 見積 → 実行予算 → 施工管理を一元化する。

## 最重要方針
- AutoCAD 経験者が違和感なく操作できること（コマンド名・短縮名・Enter/Esc/右クリック・F3/F8）。Jw_cad 利用者にも配慮する。
- 画面表示は日本語、ダークモード基本。
- **見た目だけで動作しないボタンを作らない。** 未実装機能はボタンを置かず `src/ui/notImplemented.ts` と ROADMAP.md に明記する。
- 数量計算は AI の推測ではなく、図形データと計算式（`src/quantity`）のみで求める。
- AI は画像を作らず、編集可能な `CadOperation` 列を提案する。適用前に確認でき、適用後は「元に戻す」で取り消せること。

## 単位・座標
- 内部座標は **mm**、Y軸上向き、角度はラジアン（反時計回り）。
- 画面座標(px)との変換は `src/geometry/viewport.ts` だけが行う。図形データに表示倍率を持ち込まない。
- 面積は mm²、体積は mm³ で計算し、表示時に `src/quantity/units.ts` で m / m² / m³ に換算する。

## モジュール構成（互いに独立させる）
| # | 領域 | ディレクトリ | 依存してよいもの |
|---|------|-------------|-----------------|
| 1 | CAD描画 | `src/render` | geometry, model, store |
| 2 | 座標・図形計算 | `src/geometry`（純粋関数） | なし |
| 3 | 作図・編集コマンド | `src/commands` | geometry, model, store, io |
| 4 | 土木設計 | `src/civil` | geometry, model, quantity |
| 5 | 数量計算 | `src/quantity` | geometry, model（**render に依存しない**） |
| 6 | ファイル入出力 | `src/io` | model |
| 7 | AI指示解析 | `src/ai` | model（operations） |
| 8 | 見積連携 | `src/estimate` | quantity, model |
| 9 | 3D表示 | `src/view3d` | geometry, model |
- 図面データ型: `src/model/types.ts`。図面の変更は必ず `src/model/operations.ts` の `CadOperation` を `documentStore.dispatch()` で適用する（履歴＝元に戻すが自動で効く）。
- 画面状態（選択・表示倍率・スナップ設定など）は `editorStore`。図面データ（保存対象）は `documentStore`。混ぜない。
- 新しい作図/編集コマンドは `src/commands/tools/` に `Tool` を実装し、`registry.ts` に登録する。ボタンは `src/ui/toolDefs.ts`。
- 1ファイル1機能。大きくなったら分割する。

## ファイル形式
- 独自JSON（`src/io/jsonFormat.ts`）。`format: "sekono-cad"`, `version`, `units: "mm"`。
- データ構造を変えるときは `FILE_VERSION` を上げ、旧バージョンの読込（移行処理）を追加する。既存ファイルを読めなくしない。

## テスト
- `npm test`（Vitest）: 座標変換・寸法・面積・延長・体積・保存復元・入力解析・スナップ。計算処理を変えたら必ずテストを追加・更新する。
- `npm run test:e2e`: 実ブラウザ操作の確認（`npm run dev` 起動中に実行）。
- 変更後は `npm run typecheck && npm test` が通ること。UI を変えたら E2E も通すこと。

## 進捗管理
- 作業の区切りごとに ROADMAP.md のチェックを更新する。
