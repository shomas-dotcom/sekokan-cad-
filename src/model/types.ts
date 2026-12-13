import type { Vec2 } from '../geometry/vec';

/**
 * 図面データ構造（すべての長さはmm、角度はラジアン・反時計回り、Y軸上向き）。
 * 描画（render）や数量計算（quantity）はこのデータを読むだけで、互いに依存しない。
 */

export type EntityId = string;
export type LayerId = string;

interface EntityBase {
  id: EntityId;
  layerId: LayerId;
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
}

export type Entity = LineEntity | PolylineEntity | CircleEntity | ArcEntity | TextEntity | DimensionEntity;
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
  /** 将来のセコノ連携用（現場ID等）。第1段階では未使用 */
  sekono?: { projectId?: string; siteId?: string };
}

export interface CadDocument {
  meta: DrawingMeta;
  settings: DrawingSettings;
  layers: Layer[];
  currentLayerId: LayerId;
  entities: Entity[];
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
};
