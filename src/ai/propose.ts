import type { CadDocument } from '../model/types';
import type { BBox } from '../geometry/viewport';
import { entityBBox } from '../model/entityGeometry';
import { mergeBBox } from '../geometry/measure';
import { describeAction } from './actions';
import { parseInstruction } from './ruleParser';
import { parseWithClaude } from './claudeClient';
import type { AiProposal } from './proposal';

export const documentExtents = (doc: CadDocument): BBox | null =>
  doc.entities.reduce((b, e) => mergeBBox(b, entityBBox(e)), null as BBox | null);

/** ルール解析で提案を作る（オフライン・同期） */
export const proposeByRules = (instruction: string, doc: CadDocument): AiProposal => {
  const r = parseInstruction(instruction, { extents: documentExtents(doc) });
  return {
    instruction,
    source: 'rule',
    summary: r.actions.length ? `${r.actions.length}件の図形を作図します` : '作図できる内容が見つかりませんでした',
    actions: r.actions,
    notes: r.notes,
    warnings: r.unrecognized.map((u) => `解釈できませんでした: ${u}`),
  };
};

/** Claude で提案を作る（API キーが必要） */
export const proposeByClaude = async (instruction: string, doc: CadDocument, apiKey: string, signal?: AbortSignal): Promise<AiProposal> => {
  const r = await parseWithClaude(instruction, { apiKey, layers: doc.layers.map((l) => l.name), extents: documentExtents(doc), signal });
  return {
    instruction,
    source: 'claude',
    summary: r.summary || `${r.actions.length}件の図形を作図します`,
    actions: r.actions,
    notes: [],
    warnings: r.errors.map((e) => `除外: ${e}`),
  };
};

export { describeAction };
