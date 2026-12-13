import { useEffect, useRef } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { submitInput, toolAllowsSpaces } from '../commands/controller';
import { fmtNum } from './format';

export const SCALES = [1, 2, 5, 10, 20, 50, 100, 200, 250, 300, 500, 1000];

let inputEl: HTMLInputElement | null = null;
/** キーボード入力をコマンド欄に集める */
export const focusCommandInput = (): void => inputEl?.focus();

/** 下部：コマンド入力・座標・縮尺 */
export const BottomBar = () => {
  const { prompt, log, cursor, snapEnabled, orthoEnabled, gridVisible, viewport, commandText, set } = useEditorStore();
  const { doc, dispatch } = useDocumentStore();
  const ref = useRef<HTMLInputElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => { inputEl = ref.current; }, []);
  useEffect(() => { logRef.current?.scrollTo(0, logRef.current.scrollHeight); }, [log]);

  const submit = () => {
    const t = useEditorStore.getState().commandText;
    set({ commandText: '' });
    submitInput(t);
  };

  return (
    <footer className="bottombar">
      <div className="command-area">
        <div className="command-log" ref={logRef} data-testid="command-log">
          {log.slice(-50).map((l, i) => <div key={i}>{l}</div>)}
        </div>
        <div className="command-input-row">
          <span className="prompt" data-testid="prompt">{prompt}</span>
          <input
            ref={ref}
            className="command-input"
            data-testid="command-input"
            value={commandText}
            placeholder="コマンドまたは座標を入力"
            onChange={(e) => set({ commandText: e.target.value })}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' || (e.key === ' ' && !toolAllowsSpaces())) {
                e.preventDefault();
                submit();
              }
            }}
          />
        </div>
      </div>
      <div className="status">
        <span className="coord" data-testid="coords">X: {cursor ? fmtNum(cursor.x, 1) : '-'}  Y: {cursor ? fmtNum(cursor.y, 1) : '-'} mm</span>
        <button className={`toggle ${snapEnabled ? 'on' : ''}`} onClick={() => set({ snapEnabled: !snapEnabled })} title="スナップ（F3）">スナップ</button>
        <button className={`toggle ${orthoEnabled ? 'on' : ''}`} onClick={() => set({ orthoEnabled: !orthoEnabled })} title="直交モード（F8）">直交</button>
        <button className={`toggle ${gridVisible ? 'on' : ''}`} onClick={() => set({ gridVisible: !gridVisible })} title="グリッド（F7）">グリッド</button>
        <label className="scale">
          縮尺 1:
          <select value={doc.settings.scale} onChange={(e) => dispatch([{ op: 'updateSettings', patch: { scale: Number(e.target.value) } }], '縮尺変更')}>
            {[...new Set([...SCALES, doc.settings.scale])].sort((a, b) => a - b).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <span className="zoom" title="画面上の1mあたりのピクセル数">表示 {fmtNum(viewport.zoom * 1000, 1)} px/m</span>
      </div>
    </footer>
  );
};
