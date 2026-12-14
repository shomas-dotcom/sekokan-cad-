import { useEffect, useRef, useState } from 'react';
import { runCommand, zoomExtents } from '../commands/controller';
import { listCommands } from '../commands/registry';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { zoomAt } from '../geometry/viewport';
import { DIM_TOOLS, DRAW_TOOLS } from './toolDefs';
import { NOT_IMPLEMENTED } from './notImplemented';

interface MenuItem {
  label: string;
  shortcut?: string;
  onClick: () => void;
  disabled?: boolean;
}

const Menu = ({ title, items }: { title: string; items: MenuItem[] }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);
  return (
    <div className="menu" ref={ref}>
      <button className={`menu-title ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>{title}</button>
      {open && (
        <div className="menu-dropdown">
          {items.map((it) => (
            <button key={it.label} disabled={it.disabled} onClick={() => { setOpen(false); it.onClick(); }}>
              <span>{it.label}</span>
              {it.shortcut && <span className="shortcut">{it.shortcut}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const zoomCenter = (factor: number) => {
  const s = useEditorStore.getState();
  s.set({ viewport: zoomAt(s.viewport, { x: s.canvasSize.width / 2, y: s.canvasSize.height / 2 }, factor) });
};

/** 上部：メニュー・作図ツール */
export const TopBar = () => {
  const { past, future, dirty, doc } = useDocumentStore();
  const { selection, gridVisible, activeCommand, aiOpen, view3d } = useEditorStore();
  const log = useEditorStore((s) => s.appendLog);
  return (
    <header className="topbar">
      <div className="menubar">
        <span className="app-title">SEKONO CAD</span>
        <Menu title="ファイル" items={[
          { label: '新規作成', onClick: () => runCommand('NEW') },
          { label: '開く…', shortcut: 'Ctrl+O', onClick: () => runCommand('OPEN') },
          { label: '保存（JSON）', shortcut: 'Ctrl+S', onClick: () => runCommand('SAVE') },
          { label: 'PDF出力（縮尺指定）…', shortcut: 'Ctrl+P', onClick: () => runCommand('PLOT') },
          { label: 'PDF取込（下図・図形化）…', onClick: () => runCommand('PDFIN') },
          { label: '図面読込（DXF・DWG・JWW）…', onClick: () => runCommand('IMPORT') },
          { label: 'DXF書出', onClick: () => runCommand('DXFOUT') },
          { label: 'DWG書出（AutoCAD）', onClick: () => runCommand('DWGOUT') },
          { label: 'JWW書出（Jw_cad）', onClick: () => runCommand('JWWOUT') },
          { label: '見積・実行予算…', onClick: () => runCommand('ESTIMATE') },
        ]} />
        <Menu title="編集" items={[
          { label: '元に戻す', shortcut: 'Ctrl+Z', onClick: () => runCommand('UNDO'), disabled: past.length === 0 },
          { label: 'やり直し', shortcut: 'Ctrl+Y', onClick: () => runCommand('REDO'), disabled: future.length === 0 },
          { label: '削除', shortcut: 'Delete', onClick: () => runCommand('ERASE') },
          { label: '尺度変更', shortcut: 'SC', onClick: () => runCommand('SCALE') },
          { label: 'すべて選択', shortcut: 'Ctrl+A', onClick: () => useEditorStore.getState().set({ selection: doc.entities.map((e) => e.id) }) },
          { label: '選択解除', shortcut: 'Esc', onClick: () => useEditorStore.getState().set({ selection: [] }), disabled: selection.length === 0 },
        ]} />
        <Menu title="表示" items={[
          { label: '全体表示', shortcut: 'Z', onClick: zoomExtents },
          { label: '拡大', onClick: () => zoomCenter(1.5) },
          { label: '縮小', onClick: () => zoomCenter(1 / 1.5) },
          { label: gridVisible ? 'グリッドを隠す' : 'グリッドを表示', shortcut: 'F7', onClick: () => useEditorStore.getState().set({ gridVisible: !gridVisible }) },
        ]} />
        <Menu title="ヘルプ" items={[
          { label: 'コマンド一覧', onClick: () => listCommands().forEach((c) => log(`${c.name}（${c.label}）: ${c.aliases.join(', ')}`)) },
          { label: '座標入力の書き方', onClick: () => [
            '座標入力: x,y = 絶対座標 / @dx,dy = 相対座標 / @距離<角度 = 極座標 / 数値のみ = カーソル方向へ距離指定（単位mm）',
            'Enter・スペース・右クリック = 確定 / Esc = キャンセル / F3 = スナップ / F8 = 直交',
          ].forEach(log) },
          { label: '未実装の機能', onClick: () => log(`未実装: ${NOT_IMPLEMENTED.join('、')}`) },
        ]} />
        <button className={`topbar-ai ${aiOpen ? 'active' : ''}`} onClick={() => useEditorStore.getState().set({ aiOpen: !aiOpen })} data-testid="open-ai" title="日本語・音声で作図（AI）">✦ AI作図</button>
        <button className={`topbar-3d ${view3d ? 'active' : ''}`} onClick={() => useEditorStore.getState().set({ view3d: !view3d })} data-testid="toggle-3d" title="図面から3Dモデルを表示">{view3d ? '2D図面' : '3D表示'}</button>
        <span className="doc-title">{doc.meta.title}{dirty ? ' *' : ''}</span>
      </div>
      <div className="toolbar">
        {[...DRAW_TOOLS, ...DIM_TOOLS].map((t, i) => (
          <button key={t.command} className={`tool-btn ${activeCommand === t.label || (t.command === 'DIMALIGNED' && activeCommand === '寸法') ? 'active' : ''} ${i === DRAW_TOOLS.length ? 'sep' : ''}`} title={`${t.label}（${t.command}）`}
            onClick={() => runCommand(t.command)} data-command={t.command}>
            <span className="tool-icon">{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>
    </header>
  );
};
