import { v4 as uuidv4 } from 'uuid';
import { Types } from 'mongoose';
import { withTransaction } from '../../../core/database/transaction';
import { TenantService, CreateTenantDTO } from '../../tenants/services/tenant.service';
import { UserRepository } from '../../users/repositories/user.repository';
import { UserSessionRepository } from '../../users/repositories/user-session.repository';
import { DepartmentRepository } from '../../departments/repositories/department.repository';
import { IUser } from '../../users/models/user.model';
import { ITenant, TenantPlan } from '../../tenants/models/tenant.model';
import { UserRole } from '../../../core/rbac/roles';
import { ROLE_PERMISSIONS } from '../../../core/rbac/permissions';
import { hashPassword, comparePassword } from '../../../core/security/password.utils';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken
} from '../../../core/security/jwt.utils';
import {
  UnauthorizedError,
  AccountLockedError,
  BadRequestError,
  NotFoundError,
  ConflictError
} from '../../../core/errors/app-error';
import { ErrorCode } from '../../../core/errors/error-codes';
import { runWithTenantContext, runWithBypassTenant } from '../../../core/tenant/tenant-context';

export interface OnboardDTO {
  tenantName: string;
  tenantCode: string;
  ownerEmail: string;
  ownerPassword: string;
  ownerFirstName: string;
  ownerLastName: string;
  ownerPhone?: string;
  plan?: TenantPlan;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
}

export interface LoginResult {
  user: Partial<IUser>;
  tenant: Partial<ITenant>;
  tokens: AuthTokens;
}

export class AuthService {
  constructor(
    private tenantService: TenantService = new TenantService(),
    private userRepo: UserRepository = new UserRepository(),
    private userSessionRepo: UserSessionRepository = new UserSessionRepository(),
    private departmentRepo: DepartmentRepository = new DepartmentRepository()
  ) {}

  async onboard(dto: OnboardDTO, userAgent?: string, ipAddress?: string): Promise<LoginResult> {
    return runWithBypassTenant(async () => {
      const existingUser = await this.userRepo.findByEmailGlobal(dto.ownerEmail);
      if (existingUser) {
        throw new ConflictError(`Email '${dto.ownerEmail}' is already registered`);
      }

      return withTransaction(async session => {
        // 1. Create Tenant
        const tenant = await this.tenantService.createTenant(
          {
            name: dto.tenantName,
            code: dto.tenantCode,
            plan: dto.plan || 'basic'
          },
          session
        );

        const tenantIdStr = (tenant._id as Types.ObjectId).toString();

        // Run user & department creation in the new tenant's context
        return runWithTenantContext({ tenantId: tenantIdStr }, async () => {
          // 2. Hash owner password
          const passwordHash = await hashPassword(dto.ownerPassword);

          // 3. Create Factory Owner user
          const owner = await this.userRepo.create(
            {
              tenantId: tenant._id as Types.ObjectId,
              email: dto.ownerEmail.toLowerCase().trim(),
              passwordHash,
              firstName: dto.ownerFirstName,
              lastName: dto.ownerLastName,
              phone: dto.ownerPhone,
              role: UserRole.FACTORY_OWNER,
              permissions: ROLE_PERMISSIONS[UserRole.FACTORY_OWNER],
              isActive: true,
              failedLoginAttempts: 0,
              isDeleted: false
            },
            session
          );

          // 4. Seed the 9 default departments for this tenant
          await this.departmentRepo.createDefaultDepartments(tenantIdStr, session);

          // 5. Issue session and tokens
          const jti = uuidv4();
          const tokenPayload = {
            userId: (owner._id as Types.ObjectId).toString(),
            tenantId: tenantIdStr,
            role: owner.role,
            permissions: owner.permissions
          };

          const accessToken = generateAccessToken(tokenPayload);
          const refreshToken = generateRefreshToken({ ...tokenPayload, jti });
          const refreshTokenHash = await hashPassword(refreshToken);

          const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

          await this.userSessionRepo.create(
            {
              tenantId: tenant._id as Types.ObjectId,
              userId: owner._id as Types.ObjectId,
              refreshTokenJti: jti,
              refreshTokenHash,
              userAgent,
              ipAddress,
              expiresAt
            },
            session
          );

          return {
            user: {
              _id: owner._id as Types.ObjectId,
              email: owner.email,
              firstName: owner.firstName,
              lastName: owner.lastName,
              role: owner.role,
              permissions: owner.permissions
            },
            tenant: {
              _id: tenant._id as Types.ObjectId,
              name: tenant.name,
              code: tenant.code,
              plan: tenant.plan,
              status: tenant.status
            },
            tokens: {
              accessToken,
              refreshToken,
              expiresIn: '15m'
            }
          };
        });
      });
    });
  }

  async login(email: string, password: string, userAgent?: string, ipAddress?: string): Promise<LoginResult> {
    return runWithBypassTenant(async () => {
      const user = await this.userRepo.findByEmailGlobal(email);
      if (!user) {
        throw new UnauthorizedError('Invalid email or password', ErrorCode.INVALID_CREDENTIALS);
      }

      if (!user.isActive) {
        throw new UnauthorizedError('Account is disabled. Please contact your factory administrator.');
      }

      if (user.isLocked()) {
        const remainingMinutes = Math.ceil((user.lockoutUntil!.getTime() - Date.now()) / (60 * 1000));
        throw new AccountLockedError(`Account is temporarily locked. Try again in ${remainingMinutes} minute(s).`);
      }

      const isPasswordValid = await comparePassword(password, user.passwordHash);
      if (!isPasswordValid) {
        const updatedUser = await this.userRepo.incrementFailedAttempts(user);
        if (updatedUser.isLocked()) {
          throw new AccountLockedError('Account locked due to 5 consecutive failed login attempts. Try again in 15 minutes.');
        }
        throw new UnauthorizedError('Invalid email or password', ErrorCode.INVALID_CREDENTIALS);
      }

      // Reset failed login counter on success
      await this.userRepo.resetFailedAttempts(user._id.toString());

      // Fetch tenant details
      const tenantIdStr = user.tenantId.toString();
      const tenant = await this.tenantService.getTenantById(tenantIdStr);

      if (tenant.status === 'suspended') {
        throw new UnauthorizedError('Tenant subscription is currently suspended. Please contact platform support.', ErrorCode.TENANT_SUSPENDED);
      }

      // Generate session & tokens
      const jti = uuidv4();
      const tokenPayload = {
        userId: user._id.toString(),
        tenantId: tenantIdStr,
        role: user.role,
        departmentId: user.departmentId ? user.departmentId.toString() : undefined,
        permissions: user.permissions
      };

      const accessToken = generateAccessToken(tokenPayload);
      const refreshToken = generateRefreshToken({ ...tokenPayload, jti });
      const refreshTokenHash = await hashPassword(refreshToken);

      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      // Save session in tenant context
      await runWithTenantContext({ tenantId: tenantIdStr }, async () => {
        await this.userSessionRepo.create({
          tenantId: user.tenantId,
          userId: user._id,
          refreshTokenJti: jti,
          refreshTokenHash,
          userAgent,
          ipAddress,
          expiresAt
        });
      });

      return {
        user: {
          _id: user._id as Types.ObjectId,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          departmentId: user.departmentId,
          permissions: user.permissions
        },
        tenant: {
          _id: tenant._id as Types.ObjectId,
          name: tenant.name,
          code: tenant.code,
          plan: tenant.plan,
          status: tenant.status
        },
        tokens: {
          accessToken,
          refreshToken,
          expiresIn: '15m'
        }
      };
    });
  }

  async refreshToken(token: string, userAgent?: string, ipAddress?: string): Promise<AuthTokens> {
    const payload = verifyRefreshToken(token);

    if (!payload.jti) {
      throw new UnauthorizedError('Invalid refresh token payload', ErrorCode.TOKEN_INVALID);
    }

    const session = await runWithTenantContext({ tenantId: payload.tenantId }, async () => {
      return this.userSessionRepo.findActiveByJti(payload.jti!);
    });

    if (!session) {
      throw new UnauthorizedError('Refresh token has expired or has been revoked', ErrorCode.TOKEN_INVALID);
    }

    // Rotate refresh token: revoke current session
    await runWithTenantContext({ tenantId: payload.tenantId }, async () => {
      await this.userSessionRepo.revoke(payload.jti!);
    });

    // Check user still active
    const user = await this.userRepo.findByEmailGlobal(payload.userId);
    const currentRole = user?.role || payload.role;
    const currentPermissions = user?.permissions || payload.permissions;

    // Issue new pair
    const newJti = uuidv4();
    const tokenPayload = {
      userId: payload.userId,
      tenantId: payload.tenantId,
      role: currentRole,
      departmentId: payload.departmentId,
      permissions: currentPermissions
    };

    const newAccessToken = generateAccessToken(tokenPayload);
    const newRefreshToken = generateRefreshToken({ ...tokenPayload, jti: newJti });
    const newRefreshTokenHash = await hashPassword(newRefreshToken);

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await runWithTenantContext({ tenantId: payload.tenantId }, async () => {
      await this.userSessionRepo.create({
        tenantId: new Types.ObjectId(payload.tenantId),
        userId: new Types.ObjectId(payload.userId),
        refreshTokenJti: newJti,
        refreshTokenHash: newRefreshTokenHash,
        userAgent,
        ipAddress,
        expiresAt
      });
    });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: '15m'
    };
  }

  async logout(jti?: string, userId?: string): Promise<void> {
    if (jti) {
      await this.userSessionRepo.revoke(jti);
    } else if (userId) {
      await this.userSessionRepo.revokeAllByUserId(userId);
    }
  }

  async changePassword(userId: string, currentPass: string, newPass: string): Promise<void> {
    const user = await this.userRepo.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }

    const isMatch = await comparePassword(currentPass, user.passwordHash);
    if (!isMatch) {
      throw new BadRequestError('Current password does not match');
    }

    const newPasswordHash = await hashPassword(newPass);
    await this.userRepo.update(userId, { passwordHash: newPasswordHash });

    // Revoke all existing sessions for security
    await this.userSessionRepo.revokeAllByUserId(userId);
  }

  async getMe(userId: string, tenantId: string): Promise<{ user: IUser; tenant: ITenant }> {
    const [user, tenant] = await Promise.all([
      this.userRepo.findById(userId),
      this.tenantService.getTenantById(tenantId)
    ]);

    if (!user) {
      throw new NotFoundError('User profile not found');
    }

    return { user, tenant };
  }
}

