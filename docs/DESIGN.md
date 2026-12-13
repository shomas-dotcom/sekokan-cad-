# SEKONO CAD 全体設計書

## 1. 目的
AutoCAD に近い基本操作、土木・外構専用機能、AI 作図を統合し、図面から数量・見積・実行予算・施工管理までをセコノと一元化する。

## 2. 設計方針
1. **図面データが唯一の正**：描画・数量・見積・AI はすべて図面データ（mm）を読む／`CadOperation` で変更する。
2. **描画と計算の分離**：`render` は表示だけ、`quantity` は計算だけ。互いに import しない。
3. **変更は操作列で**：`CadOperation[]` を `dispatch` → 履歴に積まれ、1回の「元に戻す」で取り消せる。AI 提案も同じ仕組みで適用前確認・取り消しが可能。
4. **拡張で既存を壊さない**：コマンドは `Tool` インターフェースを実装して登録するだけ。ファイル形式はバージョン付きで後方互換を維持。計算処理は単体テストで固定。
5. **未実装は明示**：動かないボタンは置かない。

## 3. システム構成
```
 UI (src/ui)  ──┐                        ┌── 数量計算 (src/quantity) ── 見積連携 (src/estimate) ── セコノ
                ├─ コマンド (src/commands) ┤
 描画 (src/render)┘        │               └── 土木設計 (src/civil)
                           ▼
            documentStore（図面＝model/types）  ←── AI指示解析 (src/ai) : CadOperation 提案
                           │
               ファイル入出力 (src/io)            3D表示 (src/view3d)
                           │
            座標・図形計算 (src/geometry) ← すべての土台（純粋関数）
```

## 4. モジュール一覧（9領域）
| 領域 | 場所 | 第1段階の状態 |
|---|---|---|
| CAD描画 | `src/render` | 実装（Konva、図形・グリッド・仮図形・スナップマーカー・選択枠） |
| 座標・図形計算 | `src/geometry` | 実装（ベクトル、座標変換、交点、3点円弧、寸法形状） |
| 作図・編集コマンド | `src/commands` | 実装（コマンド解析、各ツール、選択、スナップ適用） |
| 土木設計 | `src/civil` | 未実装（第2段階） |
| 数量計算 | `src/quantity` | 実装（延長・面積・体積の基本式） |
| ファイル入出力 | `src/io` | 実装（独自JSON・自動保存）。PDF/DXF は第3段階 |
| AI指示解析 | `src/ai` | 型定義のみ（第4段階） |
| 見積連携 | `src/estimate` | 未実装（第4段階） |
| 3D表示 | `src/view3d` | 未実装（第5段階） |

補助: `src/model`（データ型・操作・スナップ・図形ごとの形状処理）、`src/store`（Zustand）、`src/ui`（画面部品）。

## 5. 処理の流れ（例：長方形）
1. `REC` 入力 → `registry` が `RectTool` を生成。
2. マウス移動 → `controller.resolveCursor`（スナップ → 直交）→ `Tool.preview` で仮表示。
3. クリック／`@5000,3000` 入力 → `Tool.onPoint` → `ctx.addEntities` → `CadOperation(addEntities)` を `dispatch`。
4. `documentStore` 更新 → 描画・図形情報・数量パネルが再計算、1秒後に自動保存。

## 6. AI 作図の設計（第4段階）
指示（日本語／音声）→ 解析 → `AiProposal { instruction, summary, operations }` → 差分を仮表示して確認 → 承認で `dispatch`（1操作として履歴へ）→ 不要なら「元に戻す」。数量は AI ではなく `quantity` が計算する。

## 7. 品質
- 単体テスト（Vitest）: 座標変換・寸法・面積・延長・体積・保存復元・入力解析・スナップ・操作。
- ブラウザ操作テスト（Playwright + Chrome）: `e2e/smoke.mjs`。
