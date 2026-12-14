import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useDocumentStore } from '../store/documentStore';
import { buildSolids, solidsExtents, type Solid3d } from './build';
import { Layer3dPanel } from './Layer3dPanel';

const M = 0.001; // mm → m（three.js 側はメートルで扱う。Z軸が上）

const toShape = (pts: { x: number; y: number }[]) => {
  const s = new THREE.Shape();
  pts.forEach((p, i) => (i === 0 ? s.moveTo(p.x * M, p.y * M) : s.lineTo(p.x * M, p.y * M)));
  s.closePath();
  return s;
};

const material = (color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts });

const toObject = (s: Solid3d): THREE.Object3D => {
  switch (s.kind) {
    case 'prism': {
      const g = new THREE.ExtrudeGeometry(toShape(s.outline), { depth: s.height * M, bevelEnabled: false });
      const mesh = new THREE.Mesh(g, material(s.color));
      mesh.position.z = s.base * M;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x111111 }));
      mesh.add(edges);
      return mesh;
    }
    case 'wall': {
      const group = new THREE.Group();
      for (let i = 1; i < s.path.length; i++) {
        const a = s.path[i - 1], b = s.path[i];
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 1e-6) continue;
        const g = new THREE.BoxGeometry(L * M, s.thickness * M, s.height * M);
        const mesh = new THREE.Mesh(g, material(s.color));
        mesh.position.set(((a.x + b.x) / 2) * M, ((a.y + b.y) / 2) * M, (s.base + s.height / 2) * M);
        mesh.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
        mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: 0x111111 })));
        group.add(mesh);
      }
      return group;
    }
    case 'flatLine': {
      const g = new THREE.BufferGeometry().setFromPoints(s.path.map((p) => new THREE.Vector3(p.x * M, p.y * M, s.z * M + 0.002)));
      return new THREE.Line(g, new THREE.LineBasicMaterial({ color: s.color }));
    }
    case 'flatFill': {
      const mesh = new THREE.Mesh(new THREE.ShapeGeometry(toShape(s.outline)), material(s.color, { transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
      mesh.position.z = s.z * M + 0.001;
      return mesh;
    }
  }
};

/** 3D表示（図面から自動生成。マウス左ドラッグ=回転、右ドラッグ=移動、ホイール=拡大縮小） */
export const View3D = () => {
  const doc = useDocumentStore((s) => s.doc);
  const wrapRef = useRef<HTMLDivElement>(null);
  const ctxRef = useRef<{ renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controls: OrbitControls; model: THREE.Group; render: () => void; fitted: boolean } | null>(null);
  const solids = useMemo(() => buildSolids(doc), [doc]);

  // 初期化（1回）
  useEffect(() => {
    const el = wrapRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0x1b1f24);
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 5000);
    camera.up.set(0, 0, 1);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(30, -40, 60);
    scene.add(sun);
    const grid = new THREE.GridHelper(200, 200, 0x3a4048, 0x2a2f35);
    grid.rotation.x = Math.PI / 2;
    scene.add(grid);
    scene.add(new THREE.AxesHelper(2));
    const model = new THREE.Group();
    scene.add(model);
    const controls = new OrbitControls(camera, renderer.domElement);
    const render = () => renderer.render(scene, camera);
    controls.addEventListener('change', render);
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      renderer.setSize(r.width, r.height);
      camera.aspect = r.width / Math.max(r.height, 1);
      camera.updateProjectionMatrix();
      render();
    });
    ro.observe(el);
    ctxRef.current = { renderer, scene, camera, controls, model, render, fitted: false };
    return () => {
      ro.disconnect();
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
      ctxRef.current = null;
    };
  }, []);

  // 図面が変わったらモデルを作り直す
  useEffect(() => {
    const c = ctxRef.current;
    if (!c) return;
    for (const o of [...c.model.children]) {
      c.model.remove(o);
      o.traverse((x) => { const m = x as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); });
    }
    for (const s of solids) c.model.add(toObject(s));
    if (!c.fitted) { c.fitted = true; fit(); }
    c.render();
  }, [solids]); // eslint-disable-line react-hooks/exhaustive-deps

  const fit = () => {
    const c = ctxRef.current;
    if (!c) return;
    const ex = solidsExtents(solids) ?? { minX: 0, minY: 0, minZ: 0, maxX: 20000, maxY: 15000, maxZ: 0 };
    const cx = ((ex.minX + ex.maxX) / 2) * M, cy = ((ex.minY + ex.maxY) / 2) * M, cz = ((ex.minZ + ex.maxZ) / 2) * M;
    const size = Math.max(ex.maxX - ex.minX, ex.maxY - ex.minY, ex.maxZ - ex.minZ, 2000) * M;
    c.controls.target.set(cx, cy, cz);
    c.camera.position.set(cx + size * 0.9, cy - size * 1.2, cz + size * 0.9);
    c.camera.near = size / 1000;
    c.camera.far = size * 50;
    c.camera.updateProjectionMatrix();
    c.controls.update();
    c.render();
  };

  const counts = {
    raised: solids.filter((s) => s.kind === 'prism' || s.kind === 'wall').length,
    flat: solids.filter((s) => s.kind === 'flatLine' || s.kind === 'flatFill').length,
  };
  return (
    <div className="view3d" data-testid="view3d" data-raised={counts.raised} data-flat={counts.flat}>
      <div className="view3d-canvas" ref={wrapRef} />
      <Layer3dPanel onFit={fit} raised={counts.raised} flat={counts.flat} />
    </div>
  );
};
