import { TopBar } from './ui/TopBar';
import { LeftToolbar } from './ui/LeftToolbar';
import { RightPanel } from './ui/RightPanel';
import { BottomBar } from './ui/BottomBar';
import { CadCanvas } from './render/CadCanvas';
import { useKeyboard } from './ui/useKeyboard';
import { useAutosave } from './ui/useAutosave';

export const App = () => {
  useKeyboard();
  useAutosave();
  return (
    <div className="app">
      <TopBar />
      <LeftToolbar />
      <main className="canvas-wrap"><CadCanvas /></main>
      <RightPanel />
      <BottomBar />
    </div>
  );
};
