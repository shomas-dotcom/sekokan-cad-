import { cancelCommand, runCommand, zoomExtents } from '../commands/controller';
import { useEditorStore } from '../store/editorStore';
import { DRAW_TOOLS, EDIT_TOOLS } from './toolDefs';

/** 左側：作図・編集ツール */
export const LeftToolbar = () => {
  const { activeCommand, selection, set } = useEditorStore();
  const isSelect = activeCommand === null;
  return (
    <aside className="left-toolbar">
      <div className="tool-group-title">選択</div>
      <button className={`side-btn ${isSelect ? 'active' : ''}`} title="選択（Esc）" onClick={cancelCommand} data-command="SELECT">
        <span className="tool-icon">➚</span><span>選択</span>
      </button>
      <div className="tool-group-title">編集</div>
      {EDIT_TOOLS.map((t) => (
        <button key={t.command} className={`side-btn ${activeCommand === t.label ? 'active' : ''}`} title={`${t.label}（${t.command}）`}
          onClick={() => runCommand(t.command)} data-command={t.command}>
          <span className="tool-icon">{t.icon}</span><span>{t.label}</span>
        </button>
      ))}
      <button className="side-btn" title="元に戻す（Ctrl+Z）" onClick={() => runCommand('UNDO')}><span className="tool-icon">↶</span><span>戻す</span></button>
      <button className="side-btn" title="やり直し（Ctrl+Y）" onClick={() => runCommand('REDO')}><span className="tool-icon">↷</span><span>進む</span></button>
      <div className="tool-group-title">作図</div>
      {DRAW_TOOLS.map((t) => (
        <button key={t.command} className={`side-btn ${activeCommand === t.label ? 'active' : ''}`} title={`${t.label}（${t.command}）`}
          onClick={() => runCommand(t.command)}>
          <span className="tool-icon">{t.icon}</span><span>{t.label}</span>
        </button>
      ))}
      <div className="tool-group-title">表示</div>
      <button className="side-btn" title="全体表示（Z）" onClick={zoomExtents}><span className="tool-icon">⤢</span><span>全体</span></button>
      {selection.length > 0 && (
        <button className="side-btn" onClick={() => set({ selection: [] })}><span className="tool-icon">∅</span><span>解除</span></button>
      )}
    </aside>
  );
};
