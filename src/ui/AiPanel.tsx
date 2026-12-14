import { useEffect, useMemo, useRef, useState } from 'react';
import { useDocumentStore } from '../store/documentStore';
import { useEditorStore } from '../store/editorStore';
import { actionsToOperations, describeAction } from '../ai/actions';
import { documentExtents, proposeByClaude, proposeByRules } from '../ai/propose';
import { claudeErrorMessage, loadApiKey, saveApiKey, CLAUDE_MODEL } from '../ai/claudeClient';
import type { AiProposal } from '../ai/proposal';
import { entityBBox } from '../model/entityGeometry';
import { mergeBBox } from '../geometry/measure';
import { fitBox } from '../geometry/viewport';
import { undo } from '../commands/controller';

/* Web Speech API（Chrome / Edge / Safari）。型は標準ライブラリに無いので最小限を定義 */
interface SpeechRecognitionLike {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void; stop(): void;
}
type SRCtor = new () => SpeechRecognitionLike;
const speechCtor = (): SRCtor | null => {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const EXAMPLES = [
  '駐車場を3台 寸法付き',
  '土間コンクリート 6m×4m 寸法付き',
  'ブロック塀 延長12m 上へ',
  'U字溝 延長20m 右へ',
  '半径1.5mの円を 5000,3000 に',
  '文字「外構計画図」',
];

/** AI作図パネル：日本語・音声の指示 → 提案の確認（一覧＋プレビュー）→ 適用 → 元に戻す */
export const AiPanel = () => {
  const doc = useDocumentStore((s) => s.doc);
  const [text, setText] = useState('');
  const [mode, setMode] = useState<'rule' | 'claude'>(() => (loadApiKey() ? 'claude' : 'rule'));
  const [apiKey, setApiKey] = useState(loadApiKey);
  const [remember, setRemember] = useState(() => !!loadApiKey());
  const [proposal, setProposal] = useState<AiProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [applied, setApplied] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const SR = useMemo(speechCtor, []);
  const editor = useEditorStore.getState;

  // 提案が変わったら図面上にプレビュー（図面データにはまだ入れない）
  useEffect(() => {
    if (!proposal || proposal.actions.length === 0) { editor().set({ aiPreview: [] }); return; }
    const { entities } = actionsToOperations(proposal.actions, useDocumentStore.getState().doc);
    editor().set({ aiPreview: entities });
    const box = entities.reduce((b, e) => mergeBBox(b, entityBBox(e)), documentExtents(useDocumentStore.getState().doc));
    if (box) {
      // パネル（幅約 400px）に隠れないよう、その右側の領域に収める
      const { width, height } = editor().canvasSize;
      const PANEL = width > 900 ? 400 : 0;
      const v = fitBox(box, width - PANEL, height);
      editor().set({ viewport: { ...v, originX: v.originX + PANEL } });
    }
  }, [proposal, editor]);
  useEffect(() => () => { editor().set({ aiPreview: [] }); recRef.current?.stop(); abortRef.current?.abort(); }, [editor]);

  const analyze = async () => {
    const instruction = text.trim();
    if (!instruction) return;
    setError(''); setApplied(null);
    if (mode === 'rule') { setProposal(proposeByRules(instruction, doc)); return; }
    if (!apiKey.trim()) { setError('Claude を使うには API キーを入力してください'); return; }
    saveApiKey(remember ? apiKey.trim() : '');
    setBusy(true);
    abortRef.current = new AbortController();
    try {
      setProposal(await proposeByClaude(instruction, doc, apiKey.trim(), abortRef.current.signal));
    } catch (e) {
      if (!abortRef.current.signal.aborted) setError(claudeErrorMessage(e));
    } finally { setBusy(false); }
  };

  const apply = () => {
    if (!proposal || proposal.actions.length === 0) return;
    const { operations, entities, newLayers } = actionsToOperations(proposal.actions, useDocumentStore.getState().doc);
    const label = `AI作図: ${proposal.instruction.slice(0, 24)}`;
    useDocumentStore.getState().dispatch(operations, label);
    editor().set({ selection: entities.map((e) => e.id), aiPreview: [] });
    editor().appendLog(`${label}（図形 ${entities.length} 個${newLayers.length ? `・新規レイヤー ${newLayers.join('、')}` : ''}）。Ctrl+Z で元に戻せます`);
    setApplied(label);
    setProposal(null);
  };

  const undoApplied = () => {
    const past = useDocumentStore.getState().past;
    if (applied && past.length && past[past.length - 1].label === applied) undo();
    setApplied(null);
  };

  const toggleMic = () => {
    if (!SR) return;
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SR();
    rec.lang = 'ja-JP'; rec.interimResults = true; rec.continuous = false;
    const base = text ? `${text} ` : '';
    rec.onresult = (e) => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      setText(base + t);
    };
    rec.onerror = (e) => setError(e.error === 'not-allowed' ? 'マイクの使用が許可されていません' : `音声入力エラー: ${e.error}`);
    rec.onend = () => setListening(false);
    recRef.current = rec;
    setError('');
    setListening(true);
    rec.start();
  };

  const close = () => editor().set({ aiOpen: false, aiPreview: [] });

  return (
    <div className="ai-panel" data-testid="ai-panel" onKeyDown={(e) => e.stopPropagation()}>
      <div className="panel-header">
        <span>AI作図</span>
        <div className="panel-actions"><button onClick={close} title="閉じる">×</button></div>
      </div>
      <div className="prop-row">
        <span>解析</span>
        <select value={mode} onChange={(e) => { setMode(e.target.value as 'rule' | 'claude'); setProposal(null); }} data-testid="ai-mode">
          <option value="rule">ルール解析（オフライン）</option>
          <option value="claude">Claude（API キー）</option>
        </select>
      </div>
      {mode === 'claude' && (
        <div className="ai-key">
          <input type="password" placeholder="Anthropic API キー（sk-ant-…）" value={apiKey} onChange={(e) => setApiKey(e.target.value)} data-testid="ai-key" autoComplete="off" />
          <label><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> このブラウザに保存</label>
          <p className="muted">指示文と既存レイヤー名・図形の範囲だけを Claude（{CLAUDE_MODEL}）に送ります。キーは console.anthropic.com で発行できます。</p>
        </div>
      )}
      <textarea
        className="ai-input" rows={3} value={text} data-testid="ai-input"
        placeholder="例: 駐車場を3台 寸法付き／土間コンクリート 6m×4m"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void analyze(); } }}
      />
      <div className="ai-buttons">
        <button
          onClick={toggleMic} disabled={!SR} data-testid="ai-mic" className={listening ? 'active' : ''}
          title={SR ? '日本語で話して入力（もう一度押すと停止）' : 'このブラウザは音声入力に対応していません（Chrome・Edge・Safari で利用できます）'}
        >{listening ? '■ 停止' : '🎤 音声'}</button>
        <button className="btn-primary" onClick={() => void analyze()} disabled={busy || !text.trim()} data-testid="ai-parse">{busy ? '解析中…' : '解析（Ctrl+Enter）'}</button>
        {busy && <button onClick={() => abortRef.current?.abort()}>中止</button>}
      </div>
      <div className="ai-examples">
        {EXAMPLES.map((ex) => <button key={ex} className="chip" onClick={() => setText(ex)}>{ex}</button>)}
      </div>
      {error && <p className="error" data-testid="ai-error">{error}</p>}
      {proposal && (
        <div className="ai-proposal" data-testid="ai-proposal">
          <div className="ai-summary">{proposal.summary}</div>
          {proposal.actions.length > 0 && (
            <ol className="ai-actions">{proposal.actions.map((a, i) => <li key={i}>{describeAction(a)}</li>)}</ol>
          )}
          {proposal.notes.map((n) => <p key={n} className="muted">※ {n}</p>)}
          {proposal.warnings.map((w) => <p key={w} className="warn">⚠ {w}</p>)}
          <div className="ai-buttons">
            <button className="btn-primary" onClick={apply} disabled={proposal.actions.length === 0} data-testid="ai-apply">図面に適用</button>
            <button onClick={() => setProposal(null)} data-testid="ai-discard">破棄</button>
          </div>
          <p className="muted">紫の線が提案です。適用するまで図面は変わりません。</p>
        </div>
      )}
      {applied && (
        <div className="ai-applied">
          <span>適用しました。</span>
          <button onClick={undoApplied} data-testid="ai-undo">元に戻す</button>
        </div>
      )}
    </div>
  );
};
