import { TopBar } from './ui/TopBar';
import { LeftToolbar } from './ui/LeftToolbar';
import { RightPanel } from './ui/RightPanel';
import { BottomBar } from './ui/BottomBar';
import { CadCanvas } from './render/CadCanvas';
import { useKeyboard } from './ui/useKeyboard';
import { useAutosave } from './ui/useAutosave';
import { useEditorStore } from './store/editorStore';
import { PdfExportDialog } from './ui/PdfExportDialog';
import { PdfImportDialog } from './ui/PdfImportDialog';
import { AiPanel } from './ui/AiPanel';
import { EstimateDialog } from './ui/EstimateDialog';
import { lazy, Suspense } from 'react';

// 3D（three.js）は使うときだけ読み込む
const View3D = lazy(() => import('./view3d/View3D').then((m) => ({ default: m.View3D })));

export const App = () => {
  useKeyboard();
  useAutosave();
  const dialog = useEditorStore((s) => s.dialog);
  const aiOpen = useEditorStore((s) => s.aiOpen);
  const view3d = useEditorStore((s) => s.view3d);
  const close = () => useEditorStore.getState().set({ dialog: null });
  return (
    <div className="app">
      <TopBar />
      <LeftToolbar />
      <main className="canvas-wrap"><CadCanvas />{aiOpen && !view3d && <AiPanel />}{view3d && <Suspense fallback={<div className="view3d" />}><View3D /></Suspense>}</main>
      <RightPanel />
      <BottomBar />
      {dialog === 'pdfExport' && <PdfExportDialog onClose={close} />}
      {dialog === 'pdfImport' && <PdfImportDialog onClose={close} />}
      {dialog === 'estimate' && <EstimateDialog onClose={close} />}
    </div>
  );
};
