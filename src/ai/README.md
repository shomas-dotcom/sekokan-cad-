# ai（AI指示解析）— 第4段階以降

`proposal.ts` に AI が生成する提案の型だけを定義している（実装なし）。
AI は CadOperation の列を提案し、利用者の確認後に適用する。数量はAIでなく quantity モジュールで計算する。
