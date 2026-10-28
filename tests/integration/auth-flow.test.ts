import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Auth & Session Flow Integration Tests', () => {
  let accessToken: string;
  let refreshToken: string;
  const email = 'mechanic@apexgear.com';
  const password = 'CorrectPassword123!';

  beforeAll(async () => {
    // Setup test tenant and user
    const res = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Apex Precision Gears',
        tenantCode: 'apex-gears',
        ownerEmail: email,
        ownerPassword: password,
        ownerFirstName: 'Walter',
        ownerLastName: 'White'
      });

    accessToken = res.body.data.tokens.accessToken;
    refreshToken = res.body.data.tokens.refreshToken;
  });

  it('authenticates user with valid credentials', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.tokens.accessToken).toBeDefined();
    expect(res.body.data.tokens.refreshToken).toBeDefined();
    expect(res.body.data.user.email).toBe(email);
  });

  it('returns 401 and increments failed attempts on invalid password', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'WrongPassword!' })
      .expect(401);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rotates refresh token and revokes previous token upon refresh', async () => {
    const res = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.refreshToken).not.toBe(refreshToken);

    // Attempting to reuse old refresh token must be rejected
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);

    expect(reuseRes.body.success).toBe(false);
  });

  it('retrieves authenticated profile via GET /api/v1/auth/me', async () => {
    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe(email);
    expect(res.body.data.tenant.code).toBe('apex-gears');
  });

  it('locks account after 5 consecutive failed attempts with 423 Account Locked', async () => {
    // Send 4 more failed attempts (1 already sent in earlier test)
    for (let i = 0; i < 4; i++) {
      await request(app)
        .post('/api/v1/auth/login')
        .send({ email, password: 'WrongPassword!' });
    }

    // 5th failed attempt should trigger lockout
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(423);

    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(res.body.error.message).toContain('Account is temporarily locked');
  });
});
