import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Tenant Isolation & Plan Limits Integration Tests', () => {
  let alphaToken: string;
  let betaToken: string;
  let alphaDeptId: string;
  let alphaUserId: string;

  beforeAll(async () => {
    // 1. Onboard Factory Alpha (Basic Plan - 5 user limit)
    const alphaRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Alpha Foundry',
        tenantCode: 'alpha-foundry',
        ownerEmail: 'owner@alpha.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Alice',
        ownerLastName: 'Alpha',
        plan: 'basic'
      });
    alphaToken = alphaRes.body.data.tokens.accessToken;

    // 2. Onboard Factory Beta
    const betaRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Beta Stamping',
        tenantCode: 'beta-stamping',
        ownerEmail: 'owner@beta.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Bob',
        ownerLastName: 'Beta',
        plan: 'basic'
      });
    betaToken = betaRes.body.data.tokens.accessToken;

    // 3. Alpha creates a custom department
    const deptRes = await request(app)
      .post('/api/v1/departments')
      .set('Authorization', `Bearer ${alphaToken}`)
      .send({
        name: 'Heat Treatment Cell',
        code: 'HEAT_TREAT',
        description: 'Atmospheric furnaces and quenching'
      });
    alphaDeptId = deptRes.body.data._id;

    // 4. Alpha creates a custom user
    const userRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${alphaToken}`)
      .send({
        email: 'operator1@alpha.com',
        password: 'Password123!',
        firstName: 'John',
        lastName: 'Smith',
        role: 'Storekeeper',
        departmentId: alphaDeptId
      });
    alphaUserId = userRes.body.data._id;
  });

  it('Factory Beta cannot see Factory Alpha custom department in list', async () => {
    const res = await request(app)
      .get('/api/v1/departments')
      .set('Authorization', `Bearer ${betaToken}`)
      .expect(200);

    const deptCodes = res.body.departments.map((d: any) => d.code);
    expect(deptCodes).not.toContain('HEAT_TREAT');
    // Beta only sees its own 9 default departments
    expect(res.body.departments.length).toBe(9);
  });

  it('Factory Beta cannot see Factory Alpha users in list', async () => {
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${betaToken}`)
      .expect(200);

    const emails = res.body.users.map((u: any) => u.email);
    expect(emails).not.toContain('operator1@alpha.com');
    expect(emails).not.toContain('owner@alpha.com');
    expect(emails).toContain('owner@beta.com');
  });

  it('Factory Beta cannot access or update Factory Alpha department (returns 404)', async () => {
    const res = await request(app)
      .put(`/api/v1/departments/${alphaDeptId}`)
      .set('Authorization', `Bearer ${betaToken}`)
      .send({ name: 'Hacked Heat Treatment' })
      .expect(404);

    expect(res.body.success).toBe(false);
  });

  it('Factory Beta cannot delete Factory Alpha user (returns 404)', async () => {
    const res = await request(app)
      .delete(`/api/v1/users/${alphaUserId}`)
      .set('Authorization', `Bearer ${betaToken}`)
      .expect(404);

    expect(res.body.success).toBe(false);
  });

  it('enforces Basic subscription plan limit (max 5 users)', async () => {
    // Alpha currently has 2 users (owner + operator1). Let's create 3 more to reach the 5-user limit.
    for (let i = 2; i <= 4; i++) {
      await request(app)
        .post('/api/v1/users')
        .set('Authorization', `Bearer ${alphaToken}`)
        .send({
          email: `worker${i}@alpha.com`,
          password: 'Password123!',
          firstName: `Worker`,
          lastName: `${i}`,
          role: 'Viewer'
        })
        .expect(201);
    }

    // Now Alpha has 5 users. The 6th user creation must be rejected with 403 PLAN_LIMIT_EXCEEDED
    const res = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${alphaToken}`)
      .send({
        email: 'worker_overflow@alpha.com',
        password: 'Password123!',
        firstName: 'Overflow',
        lastName: 'User',
        role: 'Viewer'
      })
      .expect(403);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('PLAN_LIMIT_EXCEEDED');
    expect(res.body.error.message).toContain('User limit reached');
  });
});

