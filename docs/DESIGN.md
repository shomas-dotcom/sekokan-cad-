# SEKONO CAD 全体設計書

## 1. 目的
AutoCAD に近い基本操作、土木・外構専用機能、AI 作図を統合し、図面から数量・見積・実行予算・施工管理までをセコノと一元化する。

## 2. 設計方針
1. **図面データが唯一の正**：描画・数量・見積・AI・3D はすべて図面データ（mm）を読む／`CadOperation` で変更する。
2. **描画と計算の分離**：`render` は表示だけ、`quantity` は計算だけ。互いに import しない。
3. **変更は操作列で**：`CadOperation[]` を `dispatch` → 履歴に積まれ、1回の「元に戻す」で取り消せる。AI 提案・見積の編集・3D 高さの変更も同じ仕組み。
4. **拡張で既存を壊さない**：コマンドは `Tool` を実装して登録するだけ。ファイル形式はバージョン付きで後方互換を維持（v1〜v3 を読める）。計算処理は単体テストで固定、画面操作は E2E で確認。
5. **未実装は明示**：動かないボタンは置かない（`src/ui/notImplemented.ts`）。
6. **AI は推測で数量を出さない**：AI は図形データを提案するだけ。数量・金額は計算式で求める。

## 3. システム構成
```
 UI (src/ui) ──┐                         ┌─ 数量計算 (src/quantity) ─ 見積 (src/estimate) ─ CSV / セコノ連携JSON
               ├─ コマンド (src/commands) ┤
 描画 (src/render)┘        │                └─ 土木設計 (src/civil)
                          ▼
         documentStore（図面＝model/types）  ←─ AI指示解析 (src/ai)：ルール解析 / Claude → AiAction → CadOperation
                          │
     ファイル入出力 (src/io)：JSON・PDF・DXF/DWG/JWW 入出力     3D表示 (src/view3d)：three.js
                          │
         座標・図形計算 (src/geometry) ← すべての土台（純粋関数）
```

## 4. モジュール一覧（9領域）
| 領域 | 場所 | 内容 |
|---|---|---|
| CAD描画 | `src/render` | Konva。図形・ハッチング・寸法・グリッド・下図・仮図形・AI提案（紫）・スナップマーカー・グリップ |
| 座標・図形計算 | `src/geometry` | ベクトル、座標変換、交点、3点円弧、寸法形状、回転、オフセット、トリム/延長、ハッチング線 |
| 作図・編集コマンド | `src/commands` | コマンド解析・各ツール・選択・スナップ・グリップ編集 |
| 土木設計 | `src/civil` | 排水勾配（%・‰・1:n）、管底高 |
| 数量計算 | `src/quantity` | 延長・面積・体積、材料数量（コンクリート・砕石・アスファルト・ブロック・排水管）、工種別 `workLines` |
| ファイル入出力 | `src/io` | 独自JSON・自動保存、PDF縮尺出力、PDF取込（下図・ベクター図形化）、DXF・DWG（acad-ts）・JWW（ezjww）の入出力 |
| AI指示解析 | `src/ai` | 日本語ルール解析、Claude 連携、`AiAction` の検証・変換、提案 |
| 見積連携 | `src/estimate` | 見積・実行予算の計算、再計算、単価マスタ、CSV、セコノ連携 JSON |
| 3D表示 | `src/view3d` | 2D→3D 変換（純粋関数）と three.js 表示、レイヤー高さ設定 |

補助: `src/model`（データ型・操作・スナップ・図形ごとの形状処理）、`src/store`（Zustand）、`src/ui`（画面部品）。

## 5. 処理の流れ
### 長方形
1. `REC` → `registry` が `RectTool` を生成。
2. マウス移動 → `controller.resolveCursor`（スナップ → 直交）→ `Tool.preview` で仮表示。
3. クリック／`@5000,3000` → `Tool.onPoint` → `addEntities` を `dispatch`。
4. 描画・図形情報・数量が再計算、1秒後に自動保存。

### AI 作図
指示（日本語／音声）→ `proposeByRules` または `proposeByClaude` → `AiProposal { actions: AiAction[], notes, warnings }` → 一覧＋紫のプレビュー（図面には未反映）→「図面に適用」で `actionsToOperations`（不足レイヤーの作成＋図形追加）を 1 回 `dispatch` →「元に戻す」1回で全部取り消し。Claude の応答は JSON スキーマで制約し、`validateActions` で不正な値を除外。

### 図面 → 数量 → 見積
図形選択 → `workLines(工種, 入力値, 図形, 設定)` → 数量行（計算式付き）→「＋見積」で `EstimateItem`（`source` に工種・入力値・図形ID）→ 単価入力 → `estimateTotals`（数量を丸めてから単価、円未満切捨て、諸経費・消費税・実行予算・粗利）→ CSV / セコノ連携 JSON。図面を直したら `recomputeFromDrawing`。

### 2D → 3D
`buildSolids(doc)`：レイヤーの `height3d`・`base3d`（未設定はレイヤー名から初期値）で、閉じた図形 → 角柱、線 → 壁（厚さ150mm）、高さ0 → 平面。`View3D` が three.js のメッシュにして表示（Z軸上向き、m単位）。

## 6. 外部連携
- **Claude API**（任意）：利用者の API キーでブラウザから直接呼ぶ。送るのは指示文・レイヤー名・図形の範囲のみ。モデル `claude-opus-5-5`。
- **セコノ**：`sekono-cad-estimate` v1 JSON（品目・数量・単価・金額・根拠・図形ID・合計）。セコノの取込仕様確定後に合わせて直接送信を実装する。
- **DWG（AutoCAD）**：acad-ts でブラウザ内変換。書出しは 2010 形式、読込は 2000〜2018 系。図形の対応は DXF 入出力を経由（`src/io/dwg.ts`）。
- **JWW（Jw_cad）**：同梱の ezjww（WASM）で読み書き。用紙mm × レイヤグループ縮尺 = 実寸mm。対応表は `src/io/jww.ts` と ROADMAP。

## 6.1 大きな図面（数十万図形）
- 読込は Web Worker（`src/io/importWorker.ts`）で行い、画面を止めない。
- 空間索引（`src/model/spatialIndex.ts`、一様グリッド）で、描画・クリック選択・範囲選択・スナップは近くの図形だけを調べる。
- 描画は `src/render/FastEntityLayer.tsx` がレイヤー・色ごとに Canvas へ一括で描く（表示範囲外・0.4px 未満・2px 未満の文字は省略）。寸法だけ従来の部品で描く。
- 2万図形を超える図面はブラウザ内の自動保存を行わない（保存領域の上限のため。ログで知らせる）。
- 単位が設定されていない DXF/DWG は、文字の高さから「1 = 1m」かを推定して mm に換算し、縮尺も推定する（ログで知らせる）。
- 本番ビルドはクラス名を残す（acad-ts がクラス名で DXF の種類を判定するため。`vite.config.ts`）。

## 7. 品質
- 単体テスト（Vitest、145件）: 座標変換・寸法・面積・延長・体積・材料数量・見積・PDF/DXF/DWG/JWW 往復・AI 解析・Claude 応答・3D 変換・保存復元・入力解析・スナップ・操作。
- ブラウザ操作テスト（Playwright + Chrome、115項目）: `e2e/smoke.mjs`（基本）、`phase2.mjs`（編集・数量）、`phase3.mjs`（PDF・DXF）、`phase4ai.mjs`（AI作図）、`phase4est.mjs`（見積）、`phase5.mjs`（3D）、`phase6cad.mjs`（DWG・JWW 書出し→読込）。
