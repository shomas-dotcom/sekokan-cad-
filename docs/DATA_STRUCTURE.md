# データ構造

定義: `src/model/types.ts`。単位はすべて **mm**、角度はラジアン（X軸正方向から反時計回り）、Y軸上向き。

## ファイル（.sekono.json）
```jsonc
{
  "format": "sekono-cad",   // 形式名
  "version": 3,             // 形式バージョン（v1・v2 も読める。変更時は移行処理を追加）
  "units": "mm",
  "document": {
    "meta": { "title": "無題の図面", "createdAt": "ISO8601", "updatedAt": "ISO8601",
              "sekono": { "projectId": "…", "siteId": "…" } },   // セコノ連携（任意）
    "settings": { "scale": 100, "textPaperHeight": 3.5, "dimTextPaperHeight": 2.5 },
    "layers": [ { "id": "layer_0", "name": "0", "color": "#ffffff",
                  "lineType": "continuous|dashed|center|hidden", "lineWeight": 0.25, "visible": true,
                  "height3d": 1200, "base3d": 0 } ],                // 3D高さ（任意・v3）
    "currentLayerId": "layer_0",
    "entities": [ /* 図形 */ ],
    "quantitySettings": { /* 材料ロス・締固め率・密度など（v2） */ },
    "underlays": [ { "id": "…", "name": "plan.pdf p1", "dataUrl": "data:image/png…", "x": 0, "y": 0,
                     "width": 42000, "height": 29700, "opacity": 0.5, "visible": true } ],   // 下図（v2）
    "estimate": { /* 見積・実行予算（v3）下記 */ }
  }
}
```

## 図形（Entity）— 共通: `id`, `layerId`, `type`
| type | 項目 | 備考 |
|---|---|---|
| `line` | `p1`, `p2` | 直線 |
| `polyline` | `points[]`, `closed`, `shape?` | 連続線・長方形・多角形 |
| `circle` | `center`, `radius` | |
| `arc` | `center`, `radius`, `startAngle`, `endAngle` | 常に start→end 反時計回り |
| `text` | `position`, `text`, `height`, `rotation` | position は左下、height は実寸mm |
| `dimension` | `p1`, `p2`, `offset`, `orientation?`, `textHeight?` | 平行（aligned）・水平・垂直。寸法値は毎回計算 |
| `angularDim` | `center`, `startAngle`, `endAngle`, `radius` | 角度寸法 |
| `radialDim` | `center`, `radius`, `angle`, `diameter` | 半径・直径寸法 |
| `hatch` | `boundary`（polygon `points[]`・`holes?[][]`（中抜き） / circle）, `pattern`, `spacing`, `angle` | 面積は境界から中抜きを引いて計算 |

全図形共通で `color?`（#RRGGBB、省略時はレイヤー色。DWG/DXF の図形ごとの色）を持てる。

## 変更操作（CadOperation）— `src/model/operations.ts`
`addEntities` / `deleteEntities` / `replaceEntities` / `translateEntities` / `addLayer` / `updateLayer` / `deleteLayer` / `setCurrentLayer` / `updateSettings` / `setQuantitySettings` / `addUnderlay` / `updateUnderlay` / `deleteUnderlay` / `setEstimate` / `updateMeta`
- すべて純粋関数 `applyOperations(doc, ops)` で適用し、元の図面は変更しない。
- `documentStore.dispatch(ops, label)` が 1 回の「元に戻す」単位。

## AI作図 — `src/ai`
- `AiAction`（座標・寸法・レイヤー名付きの図形データ）: `line` / `polyline` / `rect` / `circle` / `arc` / `text` / `dimension` / `hatch`。
- `AiProposal { instruction, source: 'rule'|'claude', summary, actions, notes, warnings }`。
- `actionsToOperations(actions, doc)` → 不足レイヤーの `addLayer` ＋ `addEntities`。

## 見積・実行予算 — `src/estimate/types.ts`
```jsonc
{
  "title": "山田様邸 外構工事", "client": "山田様", "overheadRate": 0.1, "taxRate": 0.1,
  "items": [ {
    "id": "est_…", "name": "コンクリート", "spec": "t=100mm 発注数量（ロス込）",
    "quantity": 2.52, "unit": "m³", "unitPrice": 20000, "costPrice": 15000,
    "basis": "設計数量 × (1 + ロス5%)",
    "source": { "work": "concrete", "params": { "thickness": 100 }, "line": "発注数量（ロス込）", "entityIds": ["ent_…"] }
  } ]
}
```
- 金額 = 丸めた数量（個数系は整数、他は小数2位）× 単価、円未満切捨て。諸経費 = 直接工事費 × 率、消費税 = 税抜合計 × 率。
- `source` がある行は図面から再計算できる。手入力行は `source` なし。
- 単価マスタはブラウザの localStorage（`sekono-cad:price-master`、名称＋単位がキー）。

## セコノ連携データ（`*.sekono-estimate.json`）
`format: "sekono-cad-estimate"`, `version: 1`, `exportedAt`, `drawing { title, scale, sekono }`, `project { title, client }`, `rates`, `items[] { no, name, spec, quantity, unit, unitPrice, amount, costUnitPrice, costAmount, basis, fromDrawing, entityIds }`, `totals`。

## 画面状態（保存しない）— `src/store/editorStore.ts`
表示倍率・原点位置（Viewport）、選択、カーソル、スナップ設定、直交、グリッド、仮図形、AI提案のプレビュー、AIパネル・3D表示・ダイアログの開閉、ハッチング既定値、コマンド履歴。

## 数量計算の入出力 — `src/quantity`
| 関数 | 入力 | 出力 |
|---|---|---|
| `entityLength` / `entityArea` | 図形 | 延長 mm / 面積 mm²（閉じた図形のみ） |
| `dedupeAreaEntities` | 図形[] | ハッチングと境界図形の重複を除いた図形 |
| `volumeFromArea` | 面積 mm², 厚さ mm | 体積 mm³ |
| `concreteByArea` ほか材料関数 | 面積・延長・入力値・設定 | `QuantityLine { label, value, unit, formula }[]` |
| `workLines` | 工種・入力値・図形[]・設定 | 工種ごとの数量行（画面と見積の共通） |
| `mmToM` / `mm2ToM2` / `mm3ToM3` | | 単位換算 |

## 3D — `src/view3d/build.ts`
`buildSolids(doc)` → `Solid3d[]`: `prism { outline, base, height }` / `wall { path, base, height, thickness }` / `flatLine` / `flatFill`。`solidVolume` は 底面積×高さ・延長×厚さ×高さ。
