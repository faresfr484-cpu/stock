import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env.config';
import { UnauthorizedError } from '../errors/app-error';
import { ErrorCode } from '../errors/error-codes';
import { UserRole } from '../rbac/roles';
import { Permission } from '../rbac/permissions';

export interface TokenPayload {
  userId: string;
  tenantId: string;
  role: UserRole;
  departmentId?: string;
  permissions: Permission[];
  jti?: string;
}

export function generateAccessToken(payload: Omit<TokenPayload, 'jti'>): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as any,
    issuer: 'stockmaster-api'
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, options);
}

export function generateRefreshToken(payload: TokenPayload): string {
  const options: SignOptions = {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as any,
    issuer: 'stockmaster-api'
  };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, options);
}

export function verifyAccessToken(token: string): TokenPayload {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET) as TokenPayload;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Access token has expired', ErrorCode.TOKEN_EXPIRED);
    }
    throw new UnauthorizedError('Invalid access token', ErrorCode.TOKEN_INVALID);
  }
}

export function verifyRefreshToken(token: string): TokenPayload {
  try {
    return jwt.verify(token, env.JWT_REFRESH_SECRET) as TokenPayload;
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Refresh token has expired', ErrorCode.TOKEN_EXPIRED);
    }
    throw new UnauthorizedError('Invalid refresh token', ErrorCode.TOKEN_INVALID);
  }
}

