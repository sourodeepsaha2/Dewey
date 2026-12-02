#!/usr/bin/env node
/* eslint-disable no-console */
import fs from 'fs';
import path from 'path';
import { runFullEvaluation, checkRegressions, ComprehensiveEvalReport } from './runner';

function parseArgs() {
  const args = process.argv.slice(2);
  let outputPath = 'eval-report.json';
  let markdownPath = 'eval-summary.md';
  let baselinePath = path.resolve(__dirname, '../eval-baseline.json');
  let minRecall = 0.7;
  let minFaithfulness = 0.75;
  let maxMargin = 0.05;
  let breakChunking = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--output' && args[i + 1]) {
      outputPath = args[++i]!;
    } else if (arg === '--markdown' && args[i + 1]) {
      markdownPath = args[++i]!;
    } else if (arg === '--baseline' && args[i + 1]) {
      baselinePath = args[++i]!;
    } else if (arg === '--threshold-recall' && args[i + 1]) {
      minRecall = parseFloat(args[++i]!);
    } else if (arg === '--threshold-faithfulness' && args[i + 1]) {
      minFaithfulness = parseFloat(args[++i]!);
    } else if (arg === '--max-margin' && args[i + 1]) {
      maxMargin = parseFloat(args[++i]!);
    } else if (arg === '--break-chunking') {
      breakChunking = true;
    }
  }

  return {
    outputPath,
    markdownPath,
    baselinePath,
    minRecall,
    minFaithfulness,
    maxMargin,
    breakChunking,
  };
}

async function main() {
  const options = parseArgs();

  console.log('\n================ DEWEY RAG QUALITY EVALUATION ================');
  console.log(`Corpus: Sample Technical Dataset (8 documents)`);
  console.log(`Questions: 40 Golden Test Cases across 8 Categories`);
  console.log(
    `Chunking: ${options.breakChunking ? 'BROKEN (Simulating Regression: 20 tokens)' : 'Standard (500 tokens, 12% overlap)'}`,
  );
  console.log('Evaluating Vector-Only, Keyword-Only (BM25), and Hybrid (RRF)...\n');

  const report = await runFullEvaluation({
    breakChunking: options.breakChunking,
  });

  console.log('### RAG Retrieval & Answer Quality Comparison Table');
  console.log(report.markdownTable);
  console.log('\n==============================================================\n');

  // Load baseline if available
  let baselineReport: ComprehensiveEvalReport | undefined;
  if (fs.existsSync(options.baselinePath)) {
    try {
      const raw = fs.readFileSync(options.baselinePath, 'utf-8');
      baselineReport = JSON.parse(raw) as ComprehensiveEvalReport;
      console.log(`Loaded main-branch baseline from: ${options.baselinePath}`);
    } catch {
      console.warn(`Could not parse baseline file at ${options.baselinePath}`);
    }
  }

  // Regression check
  const check = checkRegressions(report, baselineReport, {
    minRecallAt5: options.minRecall,
    minFaithfulness: options.minFaithfulness,
    maxRegressionMargin: options.maxMargin,
  });

  // Write output files
  fs.writeFileSync(options.outputPath, JSON.stringify(report, null, 2), 'utf-8');
  console.log(`Saved detailed JSON evaluation report to: ${options.outputPath}`);

  const markdownContent =
    `# Dewey RAG Evaluation Summary\n\n${report.markdownTable}\n\n` +
    (check.passed
      ? `### Status: Passed\nAll RAG quality thresholds and regression margins satisfied.\n`
      : `### Status: FAILED (Regressions Detected)\n` +
        check.failures.map(f => `- ${f}`).join('\n') +
        '\n');

  fs.writeFileSync(options.markdownPath, markdownContent, 'utf-8');
  console.log(`Saved Markdown summary to: ${options.markdownPath}`);

  // Write to GitHub Step Summary if running in GitHub Actions
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n${markdownContent}\n`);
    } catch {
      // Ignore if step summary path is inaccessible
    }
  }

  if (!check.passed) {
    console.error('\n❌ EVALUATION REGRESSION CHECK FAILED:');
    check.failures.forEach(f => console.error(`  - ${f}`));
    console.error('\nFailing CI run to prevent quality regression.\n');
    process.exit(1);
  }

  console.log('\n✅ All evaluation checks and baseline thresholds PASSED successfully.\n');
  process.exit(0);
}

if (require.main === module) {
  main().catch(err => {
    console.error('Evaluation run failed:', err);
    process.exit(1);
  });
}
