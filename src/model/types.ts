import type { Vec2 } from '../geometry/vec';
import type { QuantitySettings } from './quantitySettings';
import type { Estimate } from '../estimate/types';

/**
 * 図面データ構造（すべての長さはmm、角度はラジアン・反時計回り、Y軸上向き）。
 * 描画（render）や数量計算（quantity）はこのデータを読むだけで、互いに依存しない。
 */

export type EntityId = string;
export type LayerId = string;

interface EntityBase {
  id: EntityId;
  layerId: LayerId;
  /** 図形ごとの色（#RRGGBB）。省略時はレイヤーの色（DWG/DXF の ByLayer） */
  color?: string;
}

export interface LineEntity extends EntityBase {
  type: 'line';
  p1: Vec2;
  p2: Vec2;
}

/** 連続線・長方形・多角形は頂点列で保持する（closed=true で閉じた図形） */
export interface PolylineEntity extends EntityBase {
  type: 'polyline';
  points: Vec2[];
  closed: boolean;
  /** 作図時の種類。数量・連携時の分類用（形状計算には影響しない） */
  shape?: 'polyline' | 'rectangle' | 'polygon';
}

export interface CircleEntity extends EntityBase {
  type: 'circle';
  center: Vec2;
  radius: number;
}

export interface ArcEntity extends EntityBase {
  type: 'arc';
  center: Vec2;
  radius: number;
  startAngle: number;
  endAngle: number;
}

export interface TextEntity extends EntityBase {
  type: 'text';
  /** 文字列の左下（基準点） */
  position: Vec2;
  text: string;
  /** 文字高さ(mm、図面上の実寸) */
  height: number;
  rotation: number;
}

/** 平行寸法（2点間の実長を表示） */
export interface DimensionEntity extends EntityBase {
  type: 'dimension';
  p1: Vec2;
  p2: Vec2;
  /** 測定線からの寸法線の距離(mm)。左側が正 */
  offset: number;
  /** 文字高さ(mm)。省略時は図面設定から算出 */
  textHeight?: number;
  /** aligned=平行寸法（既定）、horizontal=水平寸法、vertical=垂直寸法 */
  orientation?: 'aligned' | 'horizontal' | 'vertical';
}

/** 角度寸法：中心から startAngle→endAngle（反時計回り）の角度を radius の位置に表示 */
export interface AngularDimensionEntity extends EntityBase {
  type: 'angularDim';
  center: Vec2;
  startAngle: number;
  endAngle: number;
  radius: number;
  textHeight?: number;
}

/** 半径・直径寸法 */
export interface RadialDimensionEntity extends EntityBase {
  type: 'radialDim';
  center: Vec2;
  radius: number;
  /** 寸法線の向き（ラジアン） */
  angle: number;
  diameter: boolean;
  textHeight?: number;
}

export type HatchPattern = 'solid' | 'lines' | 'cross' | 'dots';

export type HatchBoundary =
  /** holes: 中抜き（島）。面積から差し引き、塗り・模様も描かない */
  | { kind: 'polygon'; points: Vec2[]; holes?: Vec2[][] }
  | { kind: 'circle'; center: Vec2; radius: number };

/** ハッチング（境界の面積を数量に使う） */
export interface HatchEntity extends EntityBase {
  type: 'hatch';
  boundary: HatchBoundary;
  pattern: HatchPattern;
  /** 線の間隔（用紙上mm）。実寸 = spacing × 縮尺 */
  spacing: number;
  /** パターンの角度（ラジアン） */
  angle: number;
}

export type Entity =
  | LineEntity | PolylineEntity | CircleEntity | ArcEntity | TextEntity
  | DimensionEntity | AngularDimensionEntity | RadialDimensionEntity | HatchEntity;
export type EntityType = Entity['type'];

/** id・layerId を持たない作成前の図形 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type EntityDraft = DistributiveOmit<Entity, 'id' | 'layerId'> & { layerId?: LayerId };

export type LineType = 'continuous' | 'dashed' | 'center' | 'hidden';

export interface Layer {
  id: LayerId;
  name: string;
  /** #RRGGBB */
  color: string;
  lineType: LineType;
  /** 線幅(mm)。印刷時の太さ。画面では最低1pxで表示 */
  lineWeight: number;
  visible: boolean;
  /** 3D表示：立ち上げ高さ(mm)。0 または未設定なら平面（厚み無し） */
  height3d?: number;
  /** 3D表示：下端の高さ(mm)。未設定は 0 */
  base3d?: number;
}

export interface DrawingSettings {
  /** 図面縮尺の分母（1:100 なら 100） */
  scale: number;
  /** 文字の用紙上高さ(mm)。実寸 = textPaperHeight × scale */
  textPaperHeight: number;
  /** 寸法文字の用紙上高さ(mm) */
  dimTextPaperHeight: number;
}

export interface DrawingMeta {
  title: string;
  createdAt: string;
  updatedAt: string;
  /** セコノ連携用（現場ID等）。見積の連携出力に含める */
  sekono?: { projectId?: string; siteId?: string };
}

/** 下図（PDF などを画像として図面の下に敷く。図形ではないので選択・数量の対象外） */
export interface Underlay {
  id: string;
  name: string;
  /** 画像（data URL） */
  dataUrl: string;
  /** 左下の位置(mm) */
  x: number;
  y: number;
  /** 図面上の幅・高さ(mm) */
  width: number;
  height: number;
  /** 不透明度 0〜1 */
  opacity: number;
  visible: boolean;
}

export interface CadDocument {
  meta: DrawingMeta;
  settings: DrawingSettings;
  layers: Layer[];
  currentLayerId: LayerId;
  entities: Entity[];
  /** 数量計算の設定（材料ロス・締固め率・密度など） */
  quantitySettings: QuantitySettings;
  /** 下図 */
  underlays: Underlay[];
  /** 見積・実行予算 */
  estimate: Estimate;
}

export const LINE_TYPE_LABELS: Record<LineType, string> = {
  continuous: '実線',
  dashed: '破線',
  center: '一点鎖線',
  hidden: '点線',
};

export const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  line: '直線',
  polyline: '連続線',
  circle: '円',
  arc: '円弧',
  text: '文字',
  dimension: '寸法',
  angularDim: '角度寸法',
  radialDim: '半径・直径寸法',
  hatch: 'ハッチング',
};

export const HATCH_PATTERN_LABELS: Record<HatchPattern, string> = {
  solid: '塗りつぶし',
  lines: '斜線',
  cross: '網目',
  dots: '砂利（点）',
};
