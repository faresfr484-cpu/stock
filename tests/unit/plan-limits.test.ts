import { Request, Response } from 'express';
import { checkPlanLimit } from '../../src/core/tenant/tenant-subscription.guard';
import { TenantModel } from '../../src/modules/tenants/models/tenant.model';
import { UserModel } from '../../src/modules/users/models/user.model';
import { PlanLimitExceededError } from '../../src/core/errors/app-error';

describe('Plan Limits Guard Unit Tests', () => {
  const mockRes = {} as Response;
  const mockNext = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('passes if req.user has no tenantId (e.g. unauthenticated or platform level)', async () => {
    const req = { user: undefined } as unknown as Request;
    const guard = checkPlanLimit('users');
    await guard(req, mockRes, mockNext);
    expect(mockNext).toHaveBeenCalledWith();
  });

  it('throws PlanLimitExceededError when user count reaches maxUsers', async () => {
    const fakeTenantId = '660e8400e29b1c0000000000';
    const req = {
      user: { tenantId: fakeTenantId }
    } as unknown as Request;

    jest.spyOn(TenantModel, 'findById').mockResolvedValueOnce({
      _id: fakeTenantId,
      plan: 'basic',
      limits: { maxUsers: 5, maxWarehouses: 2, maxProducts: 200 }
    } as any);

    jest.spyOn(UserModel, 'countDocuments').mockResolvedValueOnce(5 as any);

    const guard = checkPlanLimit('users');
    await guard(req, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith(expect.any(PlanLimitExceededError));
  });

  it('allows user creation when user count is below maxUsers', async () => {
    const fakeTenantId = '660e8400e29b1c0000000001';
    const req = {
      user: { tenantId: fakeTenantId }
    } as unknown as Request;

    jest.spyOn(TenantModel, 'findById').mockResolvedValueOnce({
      _id: fakeTenantId,
      plan: 'pro',
      limits: { maxUsers: 50, maxWarehouses: 10, maxProducts: 5000 }
    } as any);

    jest.spyOn(UserModel, 'countDocuments').mockResolvedValueOnce(12 as any);

    const guard = checkPlanLimit('users');
    await guard(req, mockRes, mockNext);

    expect(mockNext).toHaveBeenCalledWith();
  });
});

