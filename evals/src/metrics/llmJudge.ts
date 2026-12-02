/**
 * LLM Judge for Dewey RAG answer evaluations
 * Scores Faithfulness (grounding in retrieved context) and Answer Relevance (accuracy to reference answer).
 */

export interface JudgeEvaluationResult {
  score: number; // 0.0 to 1.0
  reasoning: string;
}

export interface ILLMJudge {
  evaluateFaithfulness(context: string, answer: string): Promise<JudgeEvaluationResult>;
  evaluateRelevance(
    question: string,
    referenceAnswer: string,
    generatedAnswer: string,
  ): Promise<JudgeEvaluationResult>;
}

export const FAITHFULNESS_RUBRIC_PROMPT = `You are an impartial, strict evaluation judge. Temperature: 0.
Your task is to evaluate the FAITHFULNESS of a generated answer with respect to the provided context.

Context:
"""
{context}
"""

Generated Answer:
"""
{answer}
"""

Evaluation Rubric:
- 1.0 (Fully Faithful): Every factual claim in the answer is directly supported by and attributable to the context. Zero hallucinations.
- 0.5 (Partially Faithful): Some claims are supported, but the answer contains extrapolations, assumptions, or ungrounded assertions.
- 0.0 (Unfaithful): The answer directly contradicts the context or is completely fabricated without contextual grounding.

Output JSON format:
{ "score": 1.0 | 0.5 | 0.0, "reasoning": "..." }`;

export const RELEVANCE_RUBRIC_PROMPT = `You are an impartial evaluation judge. Temperature: 0.
Your task is to evaluate the ANSWER RELEVANCE of a generated answer with respect to the user question and golden reference answer.

Question:
"""
{question}
"""

Reference Answer:
"""
{referenceAnswer}
"""

Generated Answer:
"""
{generatedAnswer}
"""

Evaluation Rubric:
- 1.0 (Highly Relevant): Directly and completely answers the user's question and accurately conveys all essential facts of the reference answer.
- 0.5 (Partially Relevant): Addresses the question partially, but omits key details or includes tangential information.
- 0.0 (Irrelevant): Fails to address the user question or contradicts the reference answer.

Output JSON format:
{ "score": 1.0 | 0.5 | 0.0, "reasoning": "..." }`;

/**
 * Deterministic Judge for offline, reproducible CI evaluations.
 * Evaluates context entailment and reference overlap without network/quota requirements.
 */
export class DeterministicJudge implements ILLMJudge {
  async evaluateFaithfulness(context: string, answer: string): Promise<JudgeEvaluationResult> {
    if (!answer || answer.trim().length === 0) {
      return { score: 0.0, reasoning: 'Generated answer is empty.' };
    }

    if (answer.includes('do not have enough information in the provided context')) {
      return { score: 1.0, reasoning: 'Model correctly acknowledged insufficient context.' };
    }

    // Tokenize answer into meaningful keywords (excluding stop words)
    const stopWords = new Set([
      'the',
      'and',
      'with',
      'from',
      'that',
      'this',
      'using',
      'into',
      'what',
      'which',
      'about',
      'have',
      'been',
    ]);
    const answerWords = answer
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w));

    if (answerWords.length === 0) {
      return { score: 1.0, reasoning: 'Answer contains no unsupported claims.' };
    }

    const lowerContext = context.toLowerCase();
    const supportedWords = answerWords.filter(w => lowerContext.includes(w)).length;
    const supportRatio = supportedWords / answerWords.length;

    let score = 1.0;
    let reasoning = 'All key claims in the answer are supported by the retrieved context.';

    if (supportRatio >= 0.7) {
      score = 1.0;
      reasoning = `High contextual support (${Math.round(supportRatio * 100)}% of claims directly grounded).`;
    } else if (supportRatio >= 0.4) {
      score = 0.5;
      reasoning = `Partial contextual support (${Math.round(supportRatio * 100)}% of claims grounded; some ungrounded claims).`;
    } else {
      score = 0.0;
      reasoning = `Low contextual support (${Math.round(supportRatio * 100)}% of claims grounded; substantial hallucination).`;
    }

    return { score, reasoning };
  }

  async evaluateRelevance(
    _question: string,
    referenceAnswer: string,
    generatedAnswer: string,
  ): Promise<JudgeEvaluationResult> {
    if (!generatedAnswer || generatedAnswer.trim().length === 0) {
      return { score: 0.0, reasoning: 'Generated answer is empty.' };
    }

    const stopWords = new Set([
      'the',
      'and',
      'with',
      'from',
      'that',
      'this',
      'using',
      'into',
      'for',
      'are',
      'was',
      'were',
    ]);
    const refKeywords = referenceAnswer
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 3 && !stopWords.has(w));

    if (refKeywords.length === 0) {
      return { score: 1.0, reasoning: 'Matches reference criteria.' };
    }

    const lowerGenerated = generatedAnswer.toLowerCase();
    const matchedKeywords = refKeywords.filter(k => lowerGenerated.includes(k)).length;
    const matchRatio = matchedKeywords / refKeywords.length;

    let score = 1.0;
    let reasoning = 'Answer directly addresses the question and matches all key reference facts.';

    if (matchRatio >= 0.6) {
      score = 1.0;
      reasoning = `High factual relevance (${Math.round(matchRatio * 100)}% key reference terms matched).`;
    } else if (matchRatio >= 0.3) {
      score = 0.5;
      reasoning = `Moderate relevance (${Math.round(matchRatio * 100)}% reference terms matched; partial coverage).`;
    } else {
      score = 0.0;
      reasoning = `Low relevance (${Math.round(matchRatio * 100)}% reference terms matched; fails to answer core question).`;
    }

    return { score, reasoning };
  }
}

let activeJudge: ILLMJudge = new DeterministicJudge();

export function setLLMJudge(judge: ILLMJudge): void {
  activeJudge = judge;
}

export function getLLMJudge(): ILLMJudge {
  return activeJudge;
}
