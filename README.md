# SEKONO CAD

日本の土木・外構工事に特化したブラウザ版 2D CAD（第1段階：基本CAD）。

## 必要環境
- Node.js 20 以上（22 で動作確認）
- PC版 Chrome / Edge（推奨）

## 起動方法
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
| `npm test` | 自動テスト（座標変換・寸法・面積・延長・体積・保存復元など） |
| `npm run typecheck` | 型チェックのみ |
| `npm run test:e2e` | 実ブラウザでの操作テスト（`npm run dev` 起動中に別ターミナルで実行。Chrome のパスは `CHROME` 環境変数で指定） |

## 基本操作
- コマンド欄（下部）に `LINE` / `L` などを入力して Enter。画面上のどこでキーを打ってもコマンド欄に入ります。
- 座標入力（mm）: `x,y`（絶対）、`@dx,dy`（相対）、`@距離<角度`（極座標）、数値のみ（カーソル方向へその距離）。全角でも入力できます。
- Enter・スペース・右クリック = 確定 / Esc = キャンセル / F3 = スナップ / F8 = 直交 / F7 = グリッド
- マウスホイール = 拡大縮小、ホイールボタンのドラッグ = 画面移動
- クリック = 選択（Shift+クリックで解除）、左→右ドラッグ = 窓選択、右→左ドラッグ = 交差選択
- Ctrl+Z / Ctrl+Y = 元に戻す / やり直し、Ctrl+S = 保存、Ctrl+O = 開く、Delete = 削除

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
| DIMALIGNED | DIM | 平行寸法 |
| MOVE | M | 移動 |
| COPY | CO | 複写（連続） |
| ERASE | E | 削除 |
| UNDO / REDO | U | 元に戻す / やり直し |
| ZOOM | Z | 全体表示 |
| SAVE / OPEN / NEW | | 保存 / 開く / 新規 |

## ドキュメント
- [CLAUDE.md](CLAUDE.md) 開発ルール
- [ROADMAP.md](ROADMAP.md) 開発工程表・進捗
- [docs/DESIGN.md](docs/DESIGN.md) 全体設計書
- [docs/SCREEN_DESIGN.md](docs/SCREEN_DESIGN.md) 画面設計書
- [docs/DATA_STRUCTURE.md](docs/DATA_STRUCTURE.md) データ構造
