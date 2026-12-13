import { distance, ccwSweep } from '../geometry/vec';
import { polylineSegments } from '../model/entityGeometry';
import type { Entity } from '../model/types';

/** 図形の延長(mm)。文字・寸法は対象外で null */
export const entityLength = (e: Entity): number | null => {
  switch (e.type) {
    case 'line':
      return distance(e.p1, e.p2);
    case 'polyline':
      return polylineSegments(e.points, e.closed).reduce((s, [a, b]) => s + distance(a, b), 0);
    case 'circle':
      return 2 * Math.PI * e.radius;
    case 'arc':
      return e.radius * ccwSweep(e.startAngle, e.endAngle);
    default:
      return null;
  }
};

export const totalLength = (entities: Entity[]): number =>
  entities.reduce((s, e) => s + (entityLength(e) ?? 0), 0);
