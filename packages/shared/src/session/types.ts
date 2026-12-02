export interface Citation {
  sourceNumber: number;
  documentId: string;
  documentTitle: string;
  page: number | null;
  chunkId: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  citations?: Citation[];
  timestamp?: string;
}

export interface SessionStore {
  getSession(orgId: string, sessionId: string): Promise<ChatMessage[]>;
  addMessages(
    orgId: string,
    sessionId: string,
    messages: ChatMessage[],
    ttlSeconds?: number,
  ): Promise<void>;
  clearSession(orgId: string, sessionId: string): Promise<void>;
}
