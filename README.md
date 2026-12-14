# SEKONO CAD

日本の土木・外構工事に特化したブラウザ版 2D CAD。図面 → 数量 → 見積・実行予算 → セコノ連携、AI作図（日本語・音声）、3D表示までを1つの画面で扱います。

## 必要環境
- Node.js 20 以上（22 で動作確認）
- PC版 Chrome / Edge（推奨。音声入力は Chrome・Edge・Safari）

## すぐに使う
https://shomas-dotcom.github.io/sekokan-cad-/ （GitHub Pages。`main` に push すると `.github/workflows/pages.yml` で自動更新）

## 起動方法（開発用）
```bash
npm install
npm run dev
```
ブラウザで http://localhost:5173/ を開きます。

## その他のコマンド
| コマンド | 内容 |
|---|---|
| `npm run build` | 型チェック＋本番ビルド（`dist/`） |
| `npm run preview` | ビルド結果の確認 |
| `npm test` | 自動テスト（座標・寸法・面積・延長・体積・材料数量・見積・PDF/DXF/DWG/JWW・AI解析・3D変換・保存復元など） |
| `npm run typecheck` | 型チェックのみ |
| `npm run test:e2e` | 実ブラウザでの操作テスト（`npm run dev` 起動中に別ターミナルで実行。Chrome のパスは `CHROME` 環境変数で指定） |

## 基本操作
- コマンド欄（下部）に `LINE` / `L` などを入力して Enter。画面上のどこでキーを打ってもコマンド欄に入ります。
- 座標入力（mm）: `x,y`（絶対）、`@dx,dy`（相対）、`@距離<角度`（極座標）、数値のみ（カーソル方向へその距離）。全角でも入力できます。
- Enter・スペース・右クリック = 確定 / Esc = キャンセル / F3 = スナップ / F8 = 直交 / F7 = グリッド
- マウスホイール = 拡大縮小、ホイールボタンのドラッグ = 画面移動
- クリック = 選択（Shift+クリックで解除）、左→右ドラッグ = 窓選択、右→左ドラッグ = 交差選択、選択図形の青い四角（グリップ）をドラッグ = 形を変更
- Ctrl+Z / Ctrl+Y = 元に戻す / やり直し、Ctrl+S = 保存、Ctrl+O = 開く、Ctrl+P = PDF出力、Delete = 削除

### コマンド一覧
| コマンド | 短縮 | 内容 |
|---|---|---|
| LINE | L | 直線（C で閉じる） |
| PLINE | PL | 連続線（Enter で確定、C で閉じる） |
| RECTANG | REC | 長方形（例 `0,0` → `@5000,3000`） |
| CIRCLE | C | 円（中心 → 半径） |
| ARC | A | 円弧（始点・通過点・終点） |
| POLYGON | POL | 多角形（辺数 → 中心 → 頂点 or 半径） |
| TEXT | T | 文字 |
| HATCH | H | ハッチング（閉じた図形の内側をクリック。面積は数量計算に連動） |
| DIMALIGNED | DIM | 平行寸法 |
| DIMLINEAR | DLI | 水平・垂直寸法（H / V で固定） |
| DIMANGULAR | DAN | 角度寸法 |
| DIMRADIUS / DIMDIAMETER | DRA / DDI | 半径・直径寸法 |
| MOVE / COPY | M / CO | 移動 / 複写（連続） |
| ROTATE | RO | 回転 |
| SCALE | SC | 尺度変更（R で参照長さ指定） |
| OFFSET | O | オフセット |
| TRIM / EXTEND | TR / EX | トリム / 延長 |
| ERASE | E | 削除 |
| UNDO / REDO | U | 元に戻す / やり直し |
| ZOOM | Z | 全体表示 |
| SAVE / OPEN / NEW | | 保存 / 開く / 新規 |
| PLOT | PRINT | PDF出力（用紙・縮尺指定） |
| PDFIN | | PDF取込（下図・図形化） |
| UNDERLAYSCALE / UNDERLAYMOVE | US / UM | 下図の縮尺合わせ / 移動 |
| DXFIN / DXFOUT | | DXF読込 / 書出 |
| IMPORT | DWGIN, JWWIN, 読込 | 図面読込（DXF・DWG・JWW をファイルの中身で判定） |
| DWGOUT | DWG書出 | DWG 書出（AutoCAD 2010 形式） |
| JWWOUT | JWW書出 | JWW 書出（Jw_cad 用） |
| AI | AI作図 | AI作図パネル |
| ESTIMATE | 見積 | 見積・実行予算 |
| 3D | 3D表示 | 3D表示の切替 |

## 主な機能の使い方
- **数量計算**：図形を選択 → 右の「数量計算」で工種（コンクリート・砕石・アスファルト・ブロック・排水管）と厚さ等を入力。計算式も表示。「設定」で材料ロス・締固め率・密度などを変更。
- **見積・実行予算**：数量の各行の「＋見積」で見積に追加 → 「見積」ボタンで単価・実行単価を入力。図面を直したら「図面から再計算」。見積書／実行予算 CSV、セコノ連携データ（JSON）を出力。単価は名称・単位ごとにこのブラウザに記憶されます。
- **AI作図**：上の「AI作図」→ 日本語で入力（🎤 で音声）→「解析」→ 紫の提案と一覧を確認 →「図面に適用」。「元に戻す」1回で取り消せます。
  - ルール解析（オフライン）：例「駐車場を3台 寸法付き」「土間コンクリート 6m×4m」「ブロック塀 延長12m 上へ」「半径1.5mの円を 5000,3000 に」「文字「外構計画図」」
  - Claude（任意）：Anthropic の API キーを入力すると、より自由な指示を解析します（指示文・レイヤー名・図形の範囲だけを送信。キーはこのブラウザにのみ保存）。
- **PDF**：ファイル > PDF出力（A4〜A1・縮尺・白黒）。PDF取込はベクターPDFなら線・文字を図形に、どのPDFでも下図（画像）として取込み、`US` で縮尺合わせ。
- **3D表示**：上の「3D表示」。レイヤーごとに高さ・下端(mm)を設定すると、閉じた図形は角柱、線は壁（厚さ150mm）として立ち上がります。

## ドキュメント
- [CLAUDE.md](CLAUDE.md) 開発ルール
- [ROADMAP.md](ROADMAP.md) 開発工程表・進捗
- [docs/DESIGN.md](docs/DESIGN.md) 全体設計書
- [docs/SCREEN_DESIGN.md](docs/SCREEN_DESIGN.md) 画面設計書
- [docs/DATA_STRUCTURE.md](docs/DATA_STRUCTURE.md) データ構造

## 使用ライブラリとライセンス
React / Konva / Zustand / jsPDF / dxf-parser / @tarikjabiri/dxf / three.js / @anthropic-ai/sdk / @node-projects/acad-ts（DWG）/ ezjww（JWW、`src/io/vendor/ezjww` に同梱）（MIT）、pdf.js（Apache-2.0）。GPL のライブラリは使っていません。
