import { useEffect, useState } from 'react';
import { Layer, Image as KImage } from 'react-konva';
import type { Viewport } from '../geometry/viewport';
import { worldToScreen } from '../geometry/viewport';
import type { Underlay } from '../model/types';

const cache = new Map<string, HTMLImageElement>();

const useImage = (src: string): HTMLImageElement | null => {
  const [img, setImg] = useState<HTMLImageElement | null>(() => {
    const c = cache.get(src);
    return c && c.complete ? c : null;
  });
  useEffect(() => {
    const c = cache.get(src);
    if (c && c.complete) { setImg(c); return; }
    const el = c ?? new Image();
    cache.set(src, el);
    const onLoad = () => setImg(el);
    el.addEventListener('load', onLoad);
    if (!c) el.src = src;
    return () => el.removeEventListener('load', onLoad);
  }, [src]);
  return img;
};

const UnderlayImage = ({ u, v }: { u: Underlay; v: Viewport }) => {
  const img = useImage(u.dataUrl);
  if (!img) return null;
  const tl = worldToScreen(v, { x: u.x, y: u.y + u.height });
  return <KImage image={img} x={tl.x} y={tl.y} width={u.width * v.zoom} height={u.height * v.zoom} opacity={u.opacity} listening={false} />;
};

/** 下図（PDFなどの画像）を図形の下に表示 */
export const UnderlayLayer = ({ underlays, viewport }: { underlays: Underlay[]; viewport: Viewport }) => (
  <Layer listening={false}>
    {underlays.filter((u) => u.visible).map((u) => <UnderlayImage key={u.id} u={u} v={viewport} />)}
  </Layer>
);
