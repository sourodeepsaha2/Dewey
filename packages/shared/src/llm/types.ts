export interface LLMMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LLMTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LLMStreamChunk {
  text: string;
  usage?: LLMTokenUsage;
}

export interface LLMStreamRequest {
  messages: LLMMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface LLMProvider {
  readonly name: string;
  generateStream(request: LLMStreamRequest): AsyncGenerator<LLMStreamChunk, void, unknown>;
}
