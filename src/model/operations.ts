import type { Vec2 } from '../geometry/vec';
import type { CadDocument, DrawingSettings, Entity, EntityId, Layer, LayerId, Underlay } from './types';
import type { QuantitySettings } from './quantitySettings';
import type { Estimate } from '../estimate/types';
import { translateEntity } from './entityGeometry';

/**
 * 図面に対する変更操作。
 * 画面操作・コマンド入力・将来のAI作図はすべてこの操作列として図面を変更する。
 * （AIは操作列を提案 → 利用者が確認 → 適用。適用後は元に戻すで取り消せる）
 */
export type CadOperation =
  | { op: 'addEntities'; entities: Entity[] }
  | { op: 'deleteEntities'; ids: EntityId[] }
  | { op: 'replaceEntities'; entities: Entity[] }
  | { op: 'translateEntities'; ids: EntityId[]; delta: Vec2 }
  | { op: 'addLayer'; layer: Layer }
  | { op: 'updateLayer'; id: LayerId; patch: Partial<Omit<Layer, 'id'>> }
  | { op: 'deleteLayer'; id: LayerId }
  | { op: 'setCurrentLayer'; id: LayerId }
  | { op: 'updateSettings'; patch: Partial<DrawingSettings> }
  | { op: 'setQuantitySettings'; settings: QuantitySettings }
  | { op: 'addUnderlay'; underlay: Underlay }
  | { op: 'updateUnderlay'; id: string; patch: Partial<Omit<Underlay, 'id'>> }
  | { op: 'deleteUnderlay'; id: string }
  | { op: 'setEstimate'; estimate: Estimate }
  | { op: 'updateMeta'; patch: Partial<Pick<CadDocument['meta'], 'title' | 'sekono'>> };

export class OperationError extends Error {}

const applyOne = (doc: CadDocument, o: CadOperation): CadDocument => {
  switch (o.op) {
    case 'addEntities': {
      const layerIds = new Set(doc.layers.map((l) => l.id));
      for (const e of o.entities) if (!layerIds.has(e.layerId)) throw new OperationError(`レイヤー ${e.layerId} が存在しません`);
      return { ...doc, entities: [...doc.entities, ...o.entities] };
    }
    case 'deleteEntities': {
      const ids = new Set(o.ids);
      return { ...doc, entities: doc.entities.filter((e) => !ids.has(e.id)) };
    }
    case 'replaceEntities': {
      const map = new Map(o.entities.map((e) => [e.id, e]));
      return { ...doc, entities: doc.entities.map((e) => map.get(e.id) ?? e) };
    }
    case 'translateEntities': {
      const ids = new Set(o.ids);
      return { ...doc, entities: doc.entities.map((e) => (ids.has(e.id) ? translateEntity(e, o.delta) : e)) };
    }
    case 'addLayer':
      if (doc.layers.some((l) => l.id === o.layer.id)) throw new OperationError('同じIDのレイヤーがあります');
      return { ...doc, layers: [...doc.layers, o.layer] };
    case 'updateLayer':
      return { ...doc, layers: doc.layers.map((l) => (l.id === o.id ? { ...l, ...o.patch } : l)) };
    case 'deleteLayer': {
      if (doc.layers.length <= 1) throw new OperationError('最後のレイヤーは削除できません');
      if (doc.entities.some((e) => e.layerId === o.id)) throw new OperationError('図形があるレイヤーは削除できません');
      const layers = doc.layers.filter((l) => l.id !== o.id);
      return { ...doc, layers, currentLayerId: doc.currentLayerId === o.id ? layers[0].id : doc.currentLayerId };
    }
    case 'setCurrentLayer':
      if (!doc.layers.some((l) => l.id === o.id)) throw new OperationError('レイヤーが存在しません');
      return { ...doc, currentLayerId: o.id };
    case 'updateSettings':
      return { ...doc, settings: { ...doc.settings, ...o.patch } };
    case 'setQuantitySettings':
      return { ...doc, quantitySettings: o.settings };
    case 'addUnderlay':
      return { ...doc, underlays: [...doc.underlays, o.underlay] };
    case 'updateUnderlay':
      return { ...doc, underlays: doc.underlays.map((u) => (u.id === o.id ? { ...u, ...o.patch } : u)) };
    case 'deleteUnderlay':
      return { ...doc, underlays: doc.underlays.filter((u) => u.id !== o.id) };
    case 'setEstimate':
      return { ...doc, estimate: o.estimate };
    case 'updateMeta':
      return { ...doc, meta: { ...doc.meta, ...o.patch } };
  }
};

/** 操作列を順に適用した新しい図面を返す（元の図面は変更しない） */
export const applyOperations = (doc: CadDocument, ops: CadOperation[]): CadDocument =>
  ops.reduce(applyOne, doc);
