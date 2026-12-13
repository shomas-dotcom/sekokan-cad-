# データ構造

定義: `src/model/types.ts`。単位はすべて **mm**、角度はラジアン（X軸正方向から反時計回り）、Y軸上向き。

## ファイル（.sekono.json）
```jsonc
{
  "format": "sekono-cad",   // 形式名
  "version": 1,             // 形式バージョン（変更時は移行処理を追加）
  "units": "mm",
  "document": {
    "meta": { "title": "無題の図面", "createdAt": "ISO8601", "updatedAt": "ISO8601",
              "sekono": { "projectId": "…", "siteId": "…" } },  // 将来のセコノ連携（任意）
    "settings": { "scale": 100, "textPaperHeight": 3.5, "dimTextPaperHeight": 2.5 },
    "layers": [ { "id": "layer_0", "name": "0", "color": "#ffffff",
                  "lineType": "continuous|dashed|center|hidden", "lineWeight": 0.25, "visible": true } ],
    "currentLayerId": "layer_0",
    "entities": [ /* 図形 */ ]
  }
}
```

## 図形（Entity）— 共通: `id`, `layerId`, `type`
| type | 項目 | 備考 |
|---|---|---|
| `line` | `p1`, `p2` | 直線 |
| `polyline` | `points[]`, `closed`, `shape?` | 連続線・長方形・多角形。`shape` は `polyline/rectangle/polygon`（分類用） |
| `circle` | `center`, `radius` | |
| `arc` | `center`, `radius`, `startAngle`, `endAngle` | 常に start→end 反時計回り |
| `text` | `position`, `text`, `height`, `rotation` | position は左下、height は実寸mm |
| `dimension` | `p1`, `p2`, `offset`, `textHeight?` | 平行寸法。寸法値は p1–p2 の実長から毎回計算（値を保存しない） |

## 変更操作（CadOperation）— `src/model/operations.ts`
`addEntities` / `deleteEntities` / `replaceEntities` / `translateEntities` / `addLayer` / `updateLayer` / `deleteLayer` / `setCurrentLayer` / `updateSettings`

- すべて純粋関数 `applyOperations(doc, ops)` で適用し、元の図面は変更しない。
- `documentStore.dispatch(ops, label)` が 1 回の「元に戻す」単位。
- AI 提案（`src/ai/proposal.ts` の `AiProposal`）も同じ操作列を持つ。

## 画面状態（保存しない）— `src/store/editorStore.ts`
表示倍率・原点位置（Viewport）、選択、カーソル、スナップ設定、直交、グリッド、仮図形、コマンド履歴。

## 数量計算の入出力 — `src/quantity`
| 関数 | 入力 | 出力 |
|---|---|---|
| `entityLength` | 図形 | 延長 mm（文字・寸法は null） |
| `entityArea` | 図形 | 面積 mm²（閉じた図形のみ） |
| `volumeFromArea` | 面積 mm², 厚さ mm | 体積 mm³ |
| `mmToM` / `mm2ToM2` / `mm3ToM3` | | 単位換算 |
