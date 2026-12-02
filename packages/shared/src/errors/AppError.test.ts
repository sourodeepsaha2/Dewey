import { AppError } from './AppError';

describe('AppError', () => {
  it('creates an operational AppError with statusCode and code', () => {
    const error = new AppError({
      message: 'Test error',
      statusCode: 400,
      code: 'BAD_REQUEST',
      details: { field: 'name' },
    });

    expect(error.message).toBe('Test error');
    expect(error.statusCode).toBe(400);
    expect(error.code).toBe('BAD_REQUEST');
    expect(error.isOperational).toBe(true);
    expect(error.details).toEqual({ field: 'name' });
    expect(error.toJSON()).toEqual({
      error: {
        code: 'BAD_REQUEST',
        message: 'Test error',
        details: { field: 'name' },
      },
    });
  });

  it('provides static helper methods for standard HTTP error types', () => {
    const badReq = AppError.badRequest('Invalid input');
    expect(badReq.statusCode).toBe(400);
    expect(badReq.code).toBe('BAD_REQUEST');

    const unauthorized = AppError.unauthorized();
    expect(unauthorized.statusCode).toBe(401);
    expect(unauthorized.code).toBe('UNAUTHORIZED');

    const forbidden = AppError.forbidden();
    expect(forbidden.statusCode).toBe(403);
    expect(forbidden.code).toBe('FORBIDDEN');

    const notFound = AppError.notFound();
    expect(notFound.statusCode).toBe(404);
    expect(notFound.code).toBe('NOT_FOUND');

    const conflict = AppError.conflict();
    expect(conflict.statusCode).toBe(409);
    expect(conflict.code).toBe('CONFLICT');

    const validation = AppError.validation('Failed validation', [{ path: 'email' }]);
    expect(validation.statusCode).toBe(422);
    expect(validation.code).toBe('VALIDATION_ERROR');

    const tenantReq = AppError.tenantRequired();
    expect(tenantReq.statusCode).toBe(400);
    expect(tenantReq.code).toBe('TENANT_REQUIRED');

    const serviceUnavail = AppError.serviceUnavailable();
    expect(serviceUnavail.statusCode).toBe(503);
    expect(serviceUnavail.code).toBe('SERVICE_UNAVAILABLE');

    const internal = AppError.internal('Unexpected failure');
    expect(internal.statusCode).toBe(500);
    expect(internal.code).toBe('INTERNAL_SERVER_ERROR');
    expect(internal.isOperational).toBe(false);
  });
});
