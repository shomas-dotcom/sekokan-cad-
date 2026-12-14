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

export const App = () => {
  useKeyboard();
  useAutosave();
  const dialog = useEditorStore((s) => s.dialog);
  const close = () => useEditorStore.getState().set({ dialog: null });
  return (
    <div className="app">
      <TopBar />
      <LeftToolbar />
      <main className="canvas-wrap"><CadCanvas /></main>
      <RightPanel />
      <BottomBar />
      {dialog === 'pdfExport' && <PdfExportDialog onClose={close} />}
      {dialog === 'pdfImport' && <PdfImportDialog onClose={close} />}
    </div>
  );
};
