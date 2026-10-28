import request from 'supertest';
import { createApp } from '../../src/app';
import { DepartmentModel } from '../../src/modules/departments/models/department.model';
import { UserModel } from '../../src/modules/users/models/user.model';
import { TenantModel } from '../../src/modules/tenants/models/tenant.model';
import { runWithTenantContext } from '../../src/core/tenant/tenant-context';

const app = createApp();

describe('Tenant Onboarding Integration Tests', () => {
  it('successfully onboards a factory tenant with owner and 9 default departments in an ACID transaction', async () => {
    const payload = {
      tenantName: 'Titan Castings Inc',
      tenantCode: 'titan-castings',
      ownerEmail: 'ceo@titancastings.com',
      ownerPassword: 'StrongPassword123!',
      ownerFirstName: 'Marcus',
      ownerLastName: 'Vance',
      ownerPhone: '+1-555-0199',
      plan: 'pro'
    };

    const res = await request(app)
      .post('/api/v1/auth/onboard')
      .send(payload)
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.tenant).toBeDefined();
    expect(res.body.data.tenant.code).toBe('titan-castings');
    expect(res.body.data.tenant.plan).toBe('pro');
    expect(res.body.data.user.email).toBe('ceo@titancastings.com');
    expect(res.body.data.user.role).toBe('FactoryOwner');
    expect(res.body.data.tokens.accessToken).toBeDefined();
    expect(res.body.data.tokens.refreshToken).toBeDefined();

    const tenantId = res.body.data.tenant._id;

    // Verify tenant exists in DB
    const tenantInDb = await TenantModel.findById(tenantId);
    expect(tenantInDb).not.toBeNull();
    expect(tenantInDb!.limits.maxUsers).toBe(50); // Pro plan limit

    // Verify user exists in DB
    const userInDb = await UserModel.findOne({ email: 'ceo@titancastings.com' }).setOptions({ bypassTenantContext: true });
    expect(userInDb).not.toBeNull();
    expect(userInDb!.tenantId.toString()).toBe(tenantId);

    // Verify all 9 default departments exist under this tenant
    await runWithTenantContext({ tenantId }, async () => {
      const departments = await DepartmentModel.find();
      expect(departments.length).toBe(9);

      const codes = departments.map(d => d.code);
      expect(codes).toContain('RAW_STORE');
      expect(codes).toContain('PRODUCTION');
      expect(codes).toContain('FG_STORE');
      expect(codes).toContain('SALES');
      expect(codes).toContain('PURCHASING');
      expect(codes).toContain('ACCOUNTING');
      expect(codes).toContain('MAINTENANCE');
      expect(codes).toContain('HR');
      expect(codes).toContain('QUALITY');

      departments.forEach(dept => {
        expect(dept.isSystemDefault).toBe(true);
        expect(dept.tenantId.toString()).toBe(tenantId);
      });
    });
  });

  it('rejects duplicate tenant code with 409 Conflict', async () => {
    const payload = {
      tenantName: 'Titan Second Plant',
      tenantCode: 'titan-castings', // Duplicate
      ownerEmail: 'manager2@titancastings.com',
      ownerPassword: 'StrongPassword123!',
      ownerFirstName: 'Sarah',
      ownerLastName: 'Connor'
    };

    const res = await request(app)
      .post('/api/v1/auth/onboard')
      .send(payload)
      .expect(409);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('rejects duplicate owner email with 409 Conflict', async () => {
    const payload = {
      tenantName: 'Vance Industries',
      tenantCode: 'vance-ind',
      ownerEmail: 'ceo@titancastings.com', // Duplicate email
      ownerPassword: 'StrongPassword123!',
      ownerFirstName: 'Marcus',
      ownerLastName: 'Vance'
    };

    const res = await request(app)
      .post('/api/v1/auth/onboard')
      .send(payload)
      .expect(409);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});

