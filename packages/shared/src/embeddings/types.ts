export interface EmbeddingProvider {
  readonly name: string;
  readonly dimension: number;
  embedBatch(texts: string[]): Promise<number[][]>;
}
