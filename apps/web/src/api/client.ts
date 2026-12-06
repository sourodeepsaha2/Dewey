import {
  RegisterRequest,
  RegisterResponse,
  LoginRequest,
  LoginResponse,
  DocumentItem,
  DocumentStatusResponse,
  ApiKeyItem,
  CreateApiKeyRequest,
  CreateApiKeyResponse,
  UsageSummaryResponse,
  Citation,
} from './types';

declare const __DEWEY_API_URL__: string | undefined;

function getDefaultApiUrl(): string {
  const raw = typeof __DEWEY_API_URL__ !== 'undefined' ? __DEWEY_API_URL__ : '';
  return raw.replace(/\/+$/, '');
}

export class ApiClient {
  private baseUrl: string;
  private token: string | null = null;

  constructor(baseUrl = getDefaultApiUrl()) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    // Restore token from localStorage if available
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem('dewey_access_token');
    }
  }

  public setToken(token: string | null): void {
    this.token = token;
    if (typeof window !== 'undefined') {
      if (token) {
        localStorage.setItem('dewey_access_token', token);
      } else {
        localStorage.removeItem('dewey_access_token');
      }
    }
  }

  public getToken(): string | null {
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {},
    customAuthHeader?: string,
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint}`;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    };

    if (customAuthHeader) {
      headers['Authorization'] = customAuthHeader;
    } else if (this.token && !headers['Authorization']) {
      headers['Authorization'] = `Bearer ${this.token}`;
    }

    if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(url, {
      ...options,
      headers,
    });

    if (!res.ok) {
      let errorMessage = `HTTP Error ${res.status}`;
      try {
        const errorJson = await res.json();
        errorMessage = errorJson.error?.message || errorMessage;
      } catch {
        // use fallback message
      }
      throw new Error(errorMessage);
    }

    if (res.status === 204) {
      return {} as T;
    }

    return res.json() as Promise<T>;
  }

  // Normalize backend auth responses ({ user, org, tokens: { accessToken, refreshToken } })
  // as well as flat test shapes ({ user, org, accessToken, refreshToken })
  private normalizeAuthResponse<T extends LoginResponse>(raw: T & {
    tokens?: { accessToken?: string; refreshToken?: string };
  }): T {
    return {
      ...raw,
      accessToken: raw.accessToken || raw.tokens?.accessToken || '',
      refreshToken: raw.refreshToken || raw.tokens?.refreshToken || '',
      org: raw.org
        ? {
            ...raw.org,
            plan: raw.org.plan || 'free',
          }
        : raw.org,
    };
  }

  // Auth endpoints
  public auth = {
    register: async (data: RegisterRequest): Promise<RegisterResponse> => {
      const raw = await this.request<
        RegisterResponse & { tokens?: { accessToken?: string; refreshToken?: string } }
      >('/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      return this.normalizeAuthResponse(raw);
    },

    login: async (data: LoginRequest): Promise<LoginResponse> => {
      const raw = await this.request<
        LoginResponse & { tokens?: { accessToken?: string; refreshToken?: string } }
      >('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      return this.normalizeAuthResponse(raw);
    },

    refresh: (refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> =>
      this.request('/v1/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
      }),
  };

  // Documents endpoints
  public documents = {
    list: (orgId: string): Promise<{ documents: DocumentItem[] }> =>
      this.request<{ documents: DocumentItem[] }>(`/v1/orgs/${orgId}/documents`),

    upload: (orgId: string, formData: FormData): Promise<{ documentId: string; status: string }> =>
      this.request(`/v1/orgs/${orgId}/documents`, {
        method: 'POST',
        body: formData,
      }),

    getStatus: (_orgId: string, documentId: string): Promise<DocumentStatusResponse> =>
      this.request<DocumentStatusResponse>(`/v1/documents/${documentId}/status`),

    delete: (orgId: string, documentId: string): Promise<{ success: boolean }> =>
      this.request(`/v1/orgs/${orgId}/documents/${documentId}`, {
        method: 'DELETE',
      }),
  };

  // API Keys endpoints
  public apiKeys = {
    list: (orgId: string): Promise<{ apiKeys: ApiKeyItem[] }> =>
      this.request<{ apiKeys: ApiKeyItem[] }>(`/v1/orgs/${orgId}/api-keys`),

    create: (orgId: string, data: CreateApiKeyRequest): Promise<CreateApiKeyResponse> =>
      this.request<CreateApiKeyResponse>(`/v1/orgs/${orgId}/api-keys`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),

    revoke: (orgId: string, keyId: string): Promise<{ success: boolean }> =>
      this.request(`/v1/orgs/${orgId}/api-keys/${keyId}`, {
        method: 'DELETE',
      }),
  };

  // Usage endpoints
  public usage = {
    get: (orgId: string, days = 30): Promise<UsageSummaryResponse> =>
      this.request<UsageSummaryResponse>(`/v1/orgs/${orgId}/usage?days=${days}`),
  };

  // Streaming Chat Playground endpoint over SSE
  public chat = {
    stream: async (
      message: string,
      options: {
        orgId?: string;
        sessionId?: string;
        apiKey?: string;
        signal?: AbortSignal;
        onToken: (token: string) => void;
        onCitation: (citations: Citation[]) => void;
        onError: (error: Error) => void;
        onDone: () => void;
      },
    ): Promise<void> => {
      const url = options.orgId ? `${this.baseUrl}/v1/orgs/${options.orgId}/chat` : `${this.baseUrl}/v1/chat`;
      const authHeader = options.apiKey
        ? `Bearer ${options.apiKey}`
        : this.token
          ? `Bearer ${this.token}`
          : undefined;

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(authHeader ? { Authorization: authHeader } : {}),
          },
          body: JSON.stringify({
            message,
            sessionId: options.sessionId,
          }),
          signal: options.signal,
        });

        if (!response.ok) {
          let errText = `HTTP ${response.status}`;
          try {
            const errJson = await response.json();
            errText = errJson.error?.message || errText;
          } catch {
            // fallback
          }
          throw new Error(errText);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('Response body is not readable');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        let isReading = true;
        while (isReading) {
          const { done, value } = await reader.read();
          if (done) {
            isReading = false;
            break;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n\n');
          buffer = lines.pop() || '';

          for (const block of lines) {
            const trimmed = block.trim();
            if (!trimmed) continue;

            const eventMatch = trimmed.match(/event:\s*(\w+)/);
            const dataMatch = trimmed.match(/data:\s*(.*)/s);

            const event = eventMatch ? eventMatch[1] : 'token';
            const rawData = dataMatch ? dataMatch[1] : '';

            if (event === 'token') {
              try {
                const parsed = JSON.parse(rawData ?? '{}');
                if (parsed.token) {
                  options.onToken(parsed.token);
                }
              } catch {
                options.onToken(rawData ?? '');
              }
            } else if (event === 'citation') {
              try {
                const parsed = JSON.parse(rawData ?? '{}');
                if (parsed.citations) {
                  options.onCitation(parsed.citations);
                }
              } catch (e) {
                // ignore invalid citation JSON
              }
            } else if (event === 'done') {
              options.onDone();
            }
          }
        }

        options.onDone();
      } catch (err) {
        if (options.signal?.aborted) {
          options.onDone();
          return;
        }
        options.onError(err instanceof Error ? err : new Error(String(err)));
      }
    },
  };
}

export const api = new ApiClient();
