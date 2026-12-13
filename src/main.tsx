import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { useDocumentStore } from './store/documentStore';
import { useEditorStore } from './store/editorStore';

// 開発時のみ：自動E2Eテスト・デバッグ用に状態を参照できるようにする
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__sekono = { useDocumentStore, useEditorStore };
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
