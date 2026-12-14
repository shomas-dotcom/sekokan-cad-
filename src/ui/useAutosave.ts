import { useEffect } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { loadAutosave, saveAutosave } from '../io/autosave';

/** 起動時に自動保存データを復元し、変更のたびに1秒後に自動保存する */
export const useAutosave = (): void => {
  useEffect(() => {
    const restored = loadAutosave();
    if (restored && restored.entities.length > 0) {
      useDocumentStore.getState().load(restored);
      useEditorStore.getState().appendLog(`前回の作業を自動復元しました（図形 ${restored.entities.length} 個）`);
    }
    let timer: number | undefined;
    const warned = new Set<string>();
    const unsub = useDocumentStore.subscribe((s, prev) => {
      if (s.doc === prev.doc) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const d = useDocumentStore.getState().doc;
        if (!saveAutosave(d) && !warned.has(d.meta.createdAt)) {
          warned.add(d.meta.createdAt);
          useEditorStore.getState().appendLog(`図形が多い（${d.entities.length.toLocaleString()} 個）ため、ブラウザ内の自動保存は行いません。「保存」でファイルに保存してください。`);
        }
      }, 1000);
    });
    return () => { unsub(); window.clearTimeout(timer); };
  }, []);
};
