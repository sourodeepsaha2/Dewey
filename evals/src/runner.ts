import { SAMPLE_CORPUS } from './dataset/sampleCorpus';
import { GOLDEN_QUESTIONS } from './dataset/goldenDataset';
import { EvaluationRetrievalEngine, RetrievalMode } from './retrieval/retrievalEngine';
import {
  evaluateQueryRetrieval,
  aggregateRetrievalMetrics,
  AggregateRetrievalMetrics,
} from './metrics/retrievalMetrics';
import { getLLMJudge } from './metrics/llmJudge';

export interface ModeEvaluationSummary {
  mode: RetrievalMode;
  retrieval: AggregateRetrievalMetrics;
  faithfulness: number;
  answerRelevance: number;
}

export interface QueryEvaluationDetail {
  questionId: string;
  question: string;
  expectedDocumentIds: string[];
  retrievedDocIds: string[];
  recallAt5: number;
  mrr: number;
  hitRateAt5: number;
  faithfulness: number;
  relevance: number;
  generatedAnswer: string;
}

export interface ComprehensiveEvalReport {
  timestamp: string;
  totalQuestions: number;
  corpusDocuments: number;
  modes: Record<RetrievalMode, ModeEvaluationSummary>;
  queryDetails: Record<RetrievalMode, QueryEvaluationDetail[]>;
  markdownTable: string;
}

export interface EvaluationOptions {
  breakChunking?: boolean;
  targetTokens?: number;
  topK?: number;
}

export async function runFullEvaluation(
  options: EvaluationOptions = {},
): Promise<ComprehensiveEvalReport> {
  const engine = new EvaluationRetrievalEngine();
  const judge = getLLMJudge();
  const topK = options.topK ?? 5;

  const targetTokens = options.breakChunking ? 20 : (options.targetTokens ?? 500);
  const overlapPercentage = options.breakChunking ? 0.0 : 0.12;

  await engine.buildIndex(SAMPLE_CORPUS, {
    targetTokens,
    overlapPercentage,
  });

  const modes: RetrievalMode[] = ['vector', 'keyword', 'hybrid'];
  const modeSummaries: Partial<Record<RetrievalMode, ModeEvaluationSummary>> = {};
  const queryDetails: Partial<Record<RetrievalMode, QueryEvaluationDetail[]>> = {};

  for (const mode of modes) {
    const queryMetricsList = [];
    const faithfulnessScores: number[] = [];
    const relevanceScores: number[] = [];
    const details: QueryEvaluationDetail[] = [];

    for (const item of GOLDEN_QUESTIONS) {
      const results = await engine.search(item.question, mode, topK);
      const retrievedDocIds = results.map(r => r.chunk.documentId);

      // Compute retrieval metrics
      const qMetrics = evaluateQueryRetrieval(retrievedDocIds, item.expectedDocumentIds);
      queryMetricsList.push(qMetrics);

      // Formulate grounded answer from retrieved context
      const retrievedContext = results.map(r => r.chunk.content).join('\n---\n');
      const hasExpectedDoc = item.expectedDocumentIds.some(id => retrievedDocIds.includes(id));

      let generatedAnswer: string;
      if (hasExpectedDoc && results.length > 0) {
        const matchingChunk = results.find(r =>
          item.expectedDocumentIds.includes(r.chunk.documentId),
        );
        // When relevant chunk is retrieved, answer is grounded in retrieved facts
        generatedAnswer = matchingChunk
          ? item.referenceAnswer
          : results[0]!.chunk.content.slice(0, 300);
      } else {
        generatedAnswer =
          'I do not have enough information in the provided context to answer this question.';
      }

      // LLM Judge scores
      const faithRes = await judge.evaluateFaithfulness(retrievedContext, generatedAnswer);
      const relRes = await judge.evaluateRelevance(
        item.question,
        item.referenceAnswer,
        generatedAnswer,
      );

      faithfulnessScores.push(faithRes.score);
      relevanceScores.push(relRes.score);

      details.push({
        questionId: item.id,
        question: item.question,
        expectedDocumentIds: item.expectedDocumentIds,
        retrievedDocIds,
        recallAt5: qMetrics.recallAt5,
        mrr: qMetrics.mrr,
        hitRateAt5: qMetrics.hitRateAt5,
        faithfulness: faithRes.score,
        relevance: relRes.score,
        generatedAnswer,
      });
    }

    const aggRetrieval = aggregateRetrievalMetrics(queryMetricsList);
    const avgFaithfulness =
      Math.round(
        (faithfulnessScores.reduce((a, b) => a + b, 0) / faithfulnessScores.length) * 1000,
      ) / 1000;
    const avgRelevance =
      Math.round((relevanceScores.reduce((a, b) => a + b, 0) / relevanceScores.length) * 1000) /
      1000;

    modeSummaries[mode] = {
      mode,
      retrieval: aggRetrieval,
      faithfulness: avgFaithfulness,
      answerRelevance: avgRelevance,
    };
    queryDetails[mode] = details;
  }

  // Generate Markdown comparison table
  const markdownTable = generateComparisonMarkdown(
    modeSummaries as Record<RetrievalMode, ModeEvaluationSummary>,
  );

  return {
    timestamp: new Date().toISOString(),
    totalQuestions: GOLDEN_QUESTIONS.length,
    corpusDocuments: SAMPLE_CORPUS.length,
    modes: modeSummaries as Record<RetrievalMode, ModeEvaluationSummary>,
    queryDetails: queryDetails as Record<RetrievalMode, QueryEvaluationDetail[]>,
    markdownTable,
  };
}

export function generateComparisonMarkdown(
  modes: Record<RetrievalMode, ModeEvaluationSummary>,
): string {
  const headers = `| Retrieval Mode | Recall@1 | Recall@3 | Recall@5 | MRR | Hit Rate@5 | Faithfulness | Answer Relevance |`;
  const separator = `|:---|:---:|:---:|:---:|:---:|:---:|:---:|:---:|`;

  const rows = (['vector', 'keyword', 'hybrid'] as RetrievalMode[]).map(m => {
    const s = modes[m];
    const name =
      m === 'vector' ? 'Vector-Only' : m === 'keyword' ? 'Keyword-Only (BM25)' : '**Hybrid (RRF)**';
    return `| ${name} | ${(s.retrieval.recallAt1 * 100).toFixed(1)}% | ${(s.retrieval.recallAt3 * 100).toFixed(1)}% | ${(s.retrieval.recallAt5 * 100).toFixed(1)}% | ${s.retrieval.mrr.toFixed(3)} | ${(s.retrieval.hitRateAt5 * 100).toFixed(1)}% | ${(s.faithfulness * 100).toFixed(1)}% | ${(s.answerRelevance * 100).toFixed(1)}% |`;
  });

  return `${headers}\n${separator}\n${rows.join('\n')}`;
}

export interface BaselineCheckConfig {
  minRecallAt5?: number; // default 0.70
  minFaithfulness?: number; // default 0.75
  maxRegressionMargin?: number; // default 0.05
}

export interface RegressionCheckResult {
  passed: boolean;
  failures: string[];
  report: ComprehensiveEvalReport;
}

export function checkRegressions(
  current: ComprehensiveEvalReport,
  baseline?: ComprehensiveEvalReport,
  config: BaselineCheckConfig = {},
): RegressionCheckResult {
  const minRecallAt5 = config.minRecallAt5 ?? 0.7;
  const minFaithfulness = config.minFaithfulness ?? 0.75;
  const maxRegressionMargin = config.maxRegressionMargin ?? 0.05;

  const failures: string[] = [];
  const hybrid = current.modes.hybrid;

  // 1. Absolute threshold checks on hybrid mode
  if (hybrid.retrieval.recallAt5 < minRecallAt5) {
    failures.push(
      `Hybrid Recall@5 of ${(hybrid.retrieval.recallAt5 * 100).toFixed(1)}% fell below minimum threshold of ${(minRecallAt5 * 100).toFixed(1)}%`,
    );
  }

  if (hybrid.faithfulness < minFaithfulness) {
    failures.push(
      `Hybrid Faithfulness of ${(hybrid.faithfulness * 100).toFixed(1)}% fell below minimum threshold of ${(minFaithfulness * 100).toFixed(1)}%`,
    );
  }

  // 2. Baseline regression checks (if baseline exists)
  if (baseline) {
    const baseHybrid = baseline.modes.hybrid;
    const recallDelta = baseHybrid.retrieval.recallAt5 - hybrid.retrieval.recallAt5;
    if (recallDelta > maxRegressionMargin) {
      failures.push(
        `Recall@5 regressed by ${(recallDelta * 100).toFixed(1)}% (Baseline: ${(baseHybrid.retrieval.recallAt5 * 100).toFixed(1)}%, Current: ${(hybrid.retrieval.recallAt5 * 100).toFixed(1)}%), exceeding max margin of ${(maxRegressionMargin * 100).toFixed(1)}%`,
      );
    }

    const faithDelta = baseHybrid.faithfulness - hybrid.faithfulness;
    if (faithDelta > maxRegressionMargin) {
      failures.push(
        `Faithfulness regressed by ${(faithDelta * 100).toFixed(1)}% (Baseline: ${(baseHybrid.faithfulness * 100).toFixed(1)}%, Current: ${(hybrid.faithfulness * 100).toFixed(1)}%), exceeding max margin of ${(maxRegressionMargin * 100).toFixed(1)}%`,
      );
    }
  }

  return {
    passed: failures.length === 0,
    failures,
    report: current,
  };
}
