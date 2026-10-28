import { ErrorCode } from './error-codes';

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: ErrorCode;
  public readonly isOperational: boolean;
  public readonly details?: unknown;

  constructor(
    message: string,
    statusCode: number = 500,
    code: ErrorCode = ErrorCode.INTERNAL_SERVER_ERROR,
    details?: unknown,
    isOperational: boolean = true
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }
}

export class BadRequestError extends AppError {
  constructor(message: string = 'Bad request', details?: unknown, code: ErrorCode = ErrorCode.BAD_REQUEST) {
    super(message, 400, code, details);
  }
}

export class ValidationError extends AppError {
  constructor(message: string = 'Validation failed', details?: unknown) {
    super(message, 422, ErrorCode.VALIDATION_ERROR, details);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Authentication required', code: ErrorCode = ErrorCode.UNAUTHORIZED) {
    super(message, 401, code);
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Access denied', code: ErrorCode = ErrorCode.FORBIDDEN) {
    super(message, 403, code);
  }
}

export class NotFoundError extends AppError {
  constructor(message: string = 'Resource not found', code: ErrorCode = ErrorCode.NOT_FOUND) {
    super(message, 404, code);
  }
}

export class ConflictError extends AppError {
  constructor(message: string = 'Resource conflict', code: ErrorCode = ErrorCode.CONFLICT, details?: unknown) {
    super(message, 409, code, details);
  }
}

export class TenantIsolationViolationError extends AppError {
  constructor(message: string = 'Cross-tenant access violation detected') {
    super(message, 403, ErrorCode.TENANT_ISOLATION_VIOLATION);
  }
}

export class PlanLimitExceededError extends AppError {
  constructor(message: string = 'Tenant subscription limit exceeded') {
    super(message, 403, ErrorCode.PLAN_LIMIT_EXCEEDED);
  }
}

export class AccountLockedError extends AppError {
  constructor(message: string = 'Account is temporarily locked due to consecutive failed attempts') {
    super(message, 423, ErrorCode.ACCOUNT_LOCKED);
  }
}

export class InsufficientStockError extends AppError {
  constructor(message: string = 'Insufficient available stock for requested operation', details?: unknown) {
    super(message, 409, ErrorCode.INSUFFICIENT_STOCK, details);
  }
}

