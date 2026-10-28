import { Request, Response, NextFunction, ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import mongoose from 'mongoose';
import { AppError } from '../errors/app-error';
import { ErrorCode } from '../errors/error-codes';
import { logger } from '../logger/logger';

export const errorHandler: ErrorRequestHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  const requestId = req.id || 'unknown';

  // Handle AppError
  if (err instanceof AppError) {
    if (!err.isOperational) {
      logger.error({ err, requestId }, `Non-operational AppError: ${err.message}`);
    }

    res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
        requestId
      }
    });
    return;
  }

  // Handle Zod Validation Errors
  if (err instanceof ZodError) {
    const formattedErrors = err.errors.map(e => ({
      field: e.path.join('.'),
      message: e.message,
      code: e.code
    }));

    res.status(422).json({
      success: false,
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Request payload validation failed',
        details: formattedErrors,
        requestId
      }
    });
    return;
  }

  // Handle Mongoose Duplicate Key Error (E11000)
  if ((err as any).code === 11000) {
    const keyValue = (err as any).keyValue;
    const keyField = keyValue ? Object.keys(keyValue).join(', ') : 'field';
    res.status(409).json({
      success: false,
      error: {
        code: ErrorCode.CONFLICT,
        message: `Duplicate resource conflict on field: ${keyField}`,
        details: keyValue,
        requestId
      }
    });
    return;
  }

  // Handle Mongoose CastError (e.g. invalid ObjectId)
  if (err instanceof mongoose.Error.CastError) {
    res.status(400).json({
      success: false,
      error: {
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid ID format for path: ${err.path}`,
        details: { path: err.path, value: err.value },
        requestId
      }
    });
    return;
  }

  // Handle Mongoose Validation Error
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map(val => ({
      field: val.path,
      message: val.message
    }));

    res.status(422).json({
      success: false,
      error: {
        code: ErrorCode.VALIDATION_ERROR,
        message: 'Database schema validation error',
        details,
        requestId
      }
    });
    return;
  }

  // Unhandled internal server errors
  logger.error({ err, requestId, path: req.path, method: req.method }, 'Unhandled Exception: ' + err.message);

  res.status(500).json({
    success: false,
    error: {
      code: ErrorCode.INTERNAL_SERVER_ERROR,
      message: process.env.NODE_ENV === 'production' ? 'An internal server error occurred' : err.message,
      requestId
    }
  });
};

