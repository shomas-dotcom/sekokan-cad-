import { useEffect } from 'react';
import { cancelCommand, getActiveTool, runCommand, submitInput } from '../commands/controller';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { focusCommandInput } from './BottomBar';

/** キーボード操作（AutoCAD互換のショートカットと、どこで打ってもコマンド欄に入る入力） */
export const useKeyboard = (): void => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const inCommand = t.classList?.contains('command-input');
      const inOtherField = !inCommand && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
      const ctrl = e.ctrlKey || e.metaKey;
      // 保存・開くはどの入力欄からでも有効
      if (ctrl && !e.shiftKey && ['s', 'o', 'p'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        (t as HTMLInputElement).blur?.();
        runCommand({ s: 'SAVE', o: 'OPEN', p: 'PLOT' }[e.key.toLowerCase()]!);
        return;
      }
      if (inOtherField || e.isComposing || useEditorStore.getState().dialog) return;
      const ed = useEditorStore.getState();
      if (e.key === 'Escape') {
        e.preventDefault();
        ed.set({ commandText: '' });
        cancelCommand();
        return;
      }
      if (e.key === 'F3') { e.preventDefault(); ed.set({ snapEnabled: !ed.snapEnabled }); ed.appendLog(`スナップ ${!ed.snapEnabled ? 'オン' : 'オフ'}`); return; }
      if (e.key === 'F8') { e.preventDefault(); ed.set({ orthoEnabled: !ed.orthoEnabled }); ed.appendLog(`直交モード ${!ed.orthoEnabled ? 'オン' : 'オフ'}`); return; }
      if (e.key === 'F7') { e.preventDefault(); ed.set({ gridVisible: !ed.gridVisible }); return; }
      if (ctrl && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); runCommand('UNDO'); return; }
      if (ctrl && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); runCommand('REDO'); return; }
      if (ctrl && e.key.toLowerCase() === 'a' && !inCommand) {
        e.preventDefault();
        ed.set({ selection: useDocumentStore.getState().doc.entities.map((x) => x.id) });
        return;
      }
      if (e.key === 'Delete' && !getActiveTool() && (!inCommand || ed.commandText === '')) {
        e.preventDefault();
        if (ed.selection.length > 0) runCommand('ERASE');
        return;
      }
      if (!inCommand && !ctrl && !e.altKey && (e.key.length === 1 || e.key === 'Enter' || e.key === 'Backspace')) {
        // キャンバス操作中でも、文字キーはコマンド欄へ
        focusCommandInput();
        e.preventDefault();
        if (e.key === 'Enter' || (e.key === ' ' && !getActiveTool()?.allowsSpaces?.())) {
          const txt = ed.commandText;
          ed.set({ commandText: '' });
          submitInput(txt);
        } else if (e.key === 'Backspace') ed.set({ commandText: ed.commandText.slice(0, -1) });
        else ed.set({ commandText: ed.commandText + e.key });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
};
