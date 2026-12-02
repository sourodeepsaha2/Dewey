export type OrgRole = 'owner' | 'admin' | 'member' | 'viewer';

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: 'free' | 'pro' | 'enterprise';
  role: OrgRole;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: User;
  org: Organization;
}

export interface RegisterRequest {
  email: string;
  password: string;
  name: string;
  orgName: string;
  orgSlug: string;
}

export interface RegisterResponse {
  message: string;
  user: User;
  org: Organization;
  accessToken: string;
  refreshToken: string;
}

export interface LoginRequest {
  email: string;
  password: string;
  orgId?: string;
}

export interface LoginResponse {
  message: string;
  accessToken: string;
  refreshToken: string;
  user: User;
  org: Organization;
}

export interface DocumentItem {
  id: string;
  title: string;
  sourceUri?: string;
  mimeType: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  contentHash: string;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  stage?: 'parse' | 'chunk' | 'embed' | 'index' | 'completed' | 'failed';
  progress?: number;
}

export interface DocumentStatusResponse {
  id: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  stage: 'parse' | 'chunk' | 'embed' | 'index' | 'completed' | 'failed';
  progress: number;
  errorMessage?: string;
}

export interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  scopes: ('chat:read' | 'docs:write' | 'docs:read')[];
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreateApiKeyRequest {
  name: string;
  scopes: ('chat:read' | 'docs:write' | 'docs:read')[];
  expiresAt?: string;
}

export interface CreateApiKeyResponse {
  id: string;
  name: string;
  key: string; // The raw secret key, shown only once!
  prefix: string;
  scopes: ('chat:read' | 'docs:write' | 'docs:read')[];
  createdAt: string;
  expiresAt: string | null;
}

export interface UsageSummaryResponse {
  summary: {
    totalTokens: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
    cacheHitRate: number;
    totalRequests: number;
  };
  daily: Array<{
    date: string;
    totalTokens: number;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
    requestCount: number;
  }>;
}

export interface Citation {
  sourceNumber: number;
  documentId: string;
  documentTitle: string;
  page?: number | null;
  chunkId: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  timestamp: string;
  isStreaming?: boolean;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
