import crypto from 'crypto';
import { EmbeddingProvider } from './types';

export class MockEmbeddingProvider implements EmbeddingProvider {
  public readonly name = 'mock';
  public readonly dimension = 1536;

  public async embedBatch(texts: string[]): Promise<number[][]> {
    return texts.map(text => this.generateDeterministicVector(text));
  }

  private generateDeterministicVector(text: string): number[] {
    const vector = new Array<number>(this.dimension);
    const hash = crypto.createHash('sha256').update(text).digest();

    let sumSquares = 0;
    for (let i = 0; i < this.dimension; i++) {
      const byte = hash[i % hash.length] ?? 0;
      // Map byte (0-255) to float in [-1.0, 1.0]
      const val = byte / 127.5 - 1.0 + Math.sin(i * 0.1);
      vector[i] = val;
      sumSquares += val * val;
    }

    // Normalize to unit length (L2 norm)
    const norm = Math.sqrt(sumSquares) || 1;
    for (let i = 0; i < this.dimension; i++) {
      vector[i] = Number(((vector[i] ?? 0) / norm).toFixed(6));
    }

    return vector;
  }
}
