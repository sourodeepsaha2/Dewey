import {
  computeRecallAtK,
  computeReciprocalRank,
  computeHitRate,
  evaluateQueryRetrieval,
  aggregateRetrievalMetrics,
} from './metrics/retrievalMetrics';
import { DeterministicJudge } from './metrics/llmJudge';
import { runFullEvaluation, checkRegressions } from './runner';
import { SAMPLE_CORPUS } from './dataset/sampleCorpus';
import { GOLDEN_QUESTIONS } from './dataset/goldenDataset';

describe('RAG Quality Evaluation Suite', () => {
  describe('Dataset Structure', () => {
    it('contains a valid technical corpus and 30-50 golden questions', () => {
      expect(SAMPLE_CORPUS.length).toBeGreaterThanOrEqual(5);
      expect(GOLDEN_QUESTIONS.length).toBeGreaterThanOrEqual(30);
      expect(GOLDEN_QUESTIONS.length).toBeLessThanOrEqual(50);

      for (const q of GOLDEN_QUESTIONS) {
        expect(q.id).toBeDefined();
        expect(q.question.length).toBeGreaterThan(10);
        expect(q.expectedDocumentIds.length).toBeGreaterThanOrEqual(1);
        expect(q.referenceAnswer.length).toBeGreaterThan(15);
      }
    });
  });

  describe('Retrieval Metrics Calculation', () => {
    it('computes recall@k correctly', () => {
      const retrieved = ['doc-1', 'doc-2', 'doc-3', 'doc-4', 'doc-5'];
      const expected = ['doc-2', 'doc-5'];

      expect(computeRecallAtK(retrieved, expected, 1)).toBe(0.0);
      expect(computeRecallAtK(retrieved, expected, 2)).toBe(0.5);
      expect(computeRecallAtK(retrieved, expected, 5)).toBe(1.0);
    });

    it('computes MRR (Mean Reciprocal Rank) correctly', () => {
      expect(computeReciprocalRank(['doc-1', 'doc-2'], ['doc-1'])).toBe(1.0);
      expect(computeReciprocalRank(['doc-1', 'doc-2'], ['doc-2'])).toBe(0.5);
      expect(computeReciprocalRank(['doc-1', 'doc-2', 'doc-3'], ['doc-3'])).toBe(1 / 3);
      expect(computeReciprocalRank(['doc-1', 'doc-2'], ['doc-99'])).toBe(0.0);
    });

    it('computes Hit Rate@k correctly', () => {
      expect(computeHitRate(['doc-1', 'doc-2'], ['doc-2'])).toBe(1.0);
      expect(computeHitRate(['doc-1', 'doc-2'], ['doc-99'])).toBe(0.0);
    });

    it('aggregates retrieval metrics across queries correctly', () => {
      const q1 = evaluateQueryRetrieval(['doc-1', 'doc-2'], ['doc-1']);
      const q2 = evaluateQueryRetrieval(['doc-3', 'doc-4'], ['doc-5']);

      const agg = aggregateRetrievalMetrics([q1, q2]);
      expect(agg.recallAt5).toBe(0.5);
      expect(agg.hitRateAt5).toBe(0.5);
    });
  });

  describe('LLM Judge Metrics', () => {
    const judge = new DeterministicJudge();

    it('scores faithfulness: gives 1.0 for grounded claims and penalizes hallucinations', async () => {
      const context = 'Dewey uses PostgreSQL Row Level Security (RLS) with non-owner role rag_app.';
      const faithfulAnswer = 'Dewey enforces isolation with PostgreSQL Row Level Security.';
      const hallucinatedAnswer =
        'Dewey is written in Ruby on Rails and deploys on Kubernetes with Apache Kafka.';

      const faithfulRes = await judge.evaluateFaithfulness(context, faithfulAnswer);
      expect(faithfulRes.score).toBeGreaterThanOrEqual(0.7);

      const unfaithfulRes = await judge.evaluateFaithfulness(context, hallucinatedAnswer);
      expect(unfaithfulRes.score).toBeLessThanOrEqual(0.5);
    });

    it('scores answer relevance: gives 1.0 for matching reference answer and 0 for off-topic answers', async () => {
      const question = 'How does Dewey enforce tenant isolation?';
      const reference =
        'Dewey enforces multi-tenant isolation using PostgreSQL Row Level Security (RLS).';
      const relevantAnswer = 'Dewey uses PostgreSQL Row Level Security (RLS) for tenant isolation.';
      const irrelevantAnswer =
        'To make pizza, prepare dough with flour and water then bake at 450 degrees.';

      const relRes = await judge.evaluateRelevance(question, reference, relevantAnswer);
      expect(relRes.score).toBe(1.0);

      const irrelRes = await judge.evaluateRelevance(question, reference, irrelevantAnswer);
      expect(irrelRes.score).toBe(0.0);
    });
  });

  describe('Retrieval Modes Comparison & Regression Check', () => {
    it('produces a comparison table comparing vector-only, keyword-only, and hybrid retrieval', async () => {
      const report = await runFullEvaluation();

      expect(report.modes.vector).toBeDefined();
      expect(report.modes.keyword).toBeDefined();
      expect(report.modes.hybrid).toBeDefined();

      // Verify Markdown comparison table formatting
      expect(report.markdownTable).toContain(
        '| Retrieval Mode | Recall@1 | Recall@3 | Recall@5 | MRR | Hit Rate@5 | Faithfulness | Answer Relevance |',
      );
      expect(report.markdownTable).toContain('Vector-Only');
      expect(report.markdownTable).toContain('Keyword-Only');
      expect(report.markdownTable).toContain('**Hybrid (RRF)**');

      // Verify healthy hybrid performance on golden dataset
      expect(report.modes.hybrid.retrieval.recallAt5).toBeGreaterThanOrEqual(0.7);
      expect(report.modes.hybrid.faithfulness).toBeGreaterThanOrEqual(0.75);

      // Verify regression check passes on healthy baseline
      const check = checkRegressions(report, report, {
        minRecallAt5: 0.7,
        minFaithfulness: 0.75,
        maxRegressionMargin: 0.05,
      });
      expect(check.passed).toBe(true);
      expect(check.failures).toHaveLength(0);
    });

    it('fails CI when a deliberately broken change (e.g. bad chunk size) is introduced', async () => {
      // 1. Run baseline healthy evaluation
      const baselineReport = await runFullEvaluation();

      // 2. Run broken evaluation simulating degraded chunk size (20 tokens)
      const brokenReport = await runFullEvaluation({ breakChunking: true });

      // 3. Regression check against baseline
      const regressionCheck = checkRegressions(brokenReport, baselineReport, {
        minRecallAt5: 0.7,
        minFaithfulness: 0.75,
        maxRegressionMargin: 0.05,
      });

      // Must fail CI check
      expect(regressionCheck.passed).toBe(false);
      expect(regressionCheck.failures.length).toBeGreaterThan(0);
      expect(
        regressionCheck.failures.some(
          f => f.includes('fell below minimum threshold') || f.includes('regressed by'),
        ),
      ).toBe(true);
    });
  });
});
