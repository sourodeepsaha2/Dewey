export type ErrorCode =
  | 'BAD_REQUEST'
  | 'UNAUTHORIZED'
  | 'PAYMENT_REQUIRED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'VALIDATION_ERROR'
  | 'TENANT_REQUIRED'
  | 'TOO_MANY_REQUESTS'
  | 'SERVICE_UNAVAILABLE'
  | 'INTERNAL_SERVER_ERROR';

export interface AppErrorJSON {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(params: {
    message: string;
    statusCode: number;
    code: ErrorCode;
    details?: unknown;
    isOperational?: boolean;
  }) {
    super(params.message);
    this.name = 'AppError';
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.details = params.details;
    this.isOperational = params.isOperational ?? true;

    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }

  public toJSON(): AppErrorJSON {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    };
  }

  public static badRequest(message = 'Bad Request', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 400,
      code: 'BAD_REQUEST',
      details,
    });
  }

  public static unauthorized(message = 'Unauthorized', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 401,
      code: 'UNAUTHORIZED',
      details,
    });
  }

  public static paymentRequired(message = 'Payment required', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 402,
      code: 'PAYMENT_REQUIRED',
      details,
    });
  }

  public static forbidden(message = 'Forbidden', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 403,
      code: 'FORBIDDEN',
      details,
    });
  }

  public static notFound(message = 'Resource not found', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 404,
      code: 'NOT_FOUND',
      details,
    });
  }

  public static conflict(message = 'Conflict', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 409,
      code: 'CONFLICT',
      details,
    });
  }

  public static validation(message = 'Validation failed', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 422,
      code: 'VALIDATION_ERROR',
      details,
    });
  }

  public static tenantRequired(message = 'Tenant organization ID is required'): AppError {
    return new AppError({
      message,
      statusCode: 400,
      code: 'TENANT_REQUIRED',
    });
  }

  public static tooManyRequests(message = 'Too many requests', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 429,
      code: 'TOO_MANY_REQUESTS',
      details,
    });
  }

  public static internal(message = 'Internal server error', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      details,
      isOperational: false,
    });
  }

  public static serviceUnavailable(message = 'Service unavailable', details?: unknown): AppError {
    return new AppError({
      message,
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      details,
    });
  }
}
