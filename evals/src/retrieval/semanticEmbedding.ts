import crypto from 'crypto';
import { EmbeddingProvider } from '@dewey/shared';

/**
 * Deterministic Semantic Embedding Provider for Evaluations.
 * Maps text into a 1536-dimensional L2-normalized vector space using
 * feature hashing over unigrams and bigrams with sublinear term weighting.
 */
export class SemanticFeatureEmbeddingProvider implements EmbeddingProvider {
  public readonly name = 'semantic_feature_eval';
  public readonly dimension = 1536;

  async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map(t => this.generateVector(t));
  }

  private generateVector(text: string): number[] {
    const vector = new Array<number>(this.dimension).fill(0);
    const stopWords = new Set([
      'the',
      'and',
      'with',
      'from',
      'that',
      'this',
      'into',
      'for',
      'are',
      'was',
      'were',
      'about',
    ]);

    const words = text
      .toLowerCase()
      .replace(/[^a-z0-9]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length > 2 && !stopWords.has(w));

    if (words.length === 0) {
      return new Array<number>(this.dimension).fill(1 / Math.sqrt(this.dimension));
    }

    // 1. Unigrams with sublinear TF weighting
    const tfMap = new Map<string, number>();
    for (const word of words) {
      tfMap.set(word, (tfMap.get(word) ?? 0) + 1);
    }

    for (const [word, tf] of tfMap.entries()) {
      const hash = crypto.createHash('md5').update(word).digest();
      const idx = hash.readUInt16BE(0) % this.dimension;
      const sign = hash.readUInt8(2) % 2 === 0 ? 1 : -1;
      const weight = (1.0 + Math.log(tf)) * (1.0 + Math.min(2.0, word.length / 5));
      vector[idx] = (vector[idx] ?? 0) + sign * weight;
    }

    // 2. Bigrams for phrase semantics
    for (let i = 0; i < words.length - 1; i++) {
      const bigram = `${words[i]}_${words[i + 1]}`;
      const hash = crypto.createHash('md5').update(bigram).digest();
      const idx = hash.readUInt16BE(0) % this.dimension;
      const sign = hash.readUInt8(2) % 2 === 0 ? 1 : -1;
      vector[idx] = (vector[idx] ?? 0) + sign * 1.5;
    }

    // 3. L2 Normalize to unit sphere
    let sumSquares = 0;
    for (let i = 0; i < this.dimension; i++) {
      const val = vector[i] ?? 0;
      sumSquares += val * val;
    }

    const norm = Math.sqrt(sumSquares) || 1;
    for (let i = 0; i < this.dimension; i++) {
      vector[i] = Number(((vector[i] ?? 0) / norm).toFixed(6));
    }

    return vector;
  }
}
