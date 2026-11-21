import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Inventory Concurrency & Zero-Overselling Tests', () => {
  let token: string;
  let warehouseId: string;
  let variantId: string;

  beforeAll(async () => {
    // 1. Onboard tenant
    const onboardRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'High Concurrency Factory',
        tenantCode: 'concurrency-factory',
        ownerEmail: 'architect@concurrency.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Ada',
        ownerLastName: 'Lovelace',
        plan: 'pro'
      });
    token = onboardRes.body.data.tokens.accessToken;

    // 2. Create Warehouse
    const whRes = await request(app)
      .post('/api/v1/warehouses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Concurrent Test Warehouse',
        code: 'WH-CONCURR',
        capacitySqFt: 10000
      });
    warehouseId = whRes.body.data._id;

    // 3. Create Product Variant
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Limited Edition Turbine Part',
        code: 'TURBINE-001',
        type: 'finished_good',
        baseUom: 'piece',
        variants: [
          {
            sku: 'TURBINE-001-LTD',
            name: 'Limited Turbine Rotor',
            sellingPrice: 500.0
          }
        ]
      });
    variantId = prodRes.body.data.variants[0]._id;

    // 4. Stock exactly 5 units in warehouse
    await request(app)
      .post('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'RECEIPT',
        variantId,
        warehouseId,
        quantity: 5,
        unitCost: 200.0,
        notes: 'Initial stock of exactly 5 limited units'
      })
      .expect(201);
  });

  it('prevents overselling when 10 concurrent requests compete for 5 items', async () => {
    // Fire 10 simultaneous requests trying to issue 1 unit each
    const issuePromises = Array.from({ length: 10 }, (_, i) =>
      request(app)
        .post('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'ISSUE',
          variantId,
          warehouseId,
          quantity: 1,
          referenceType: 'SO',
          referenceId: `CONCURRENT-SO-${i + 1}`,
          notes: `Parallel checkout attempt #${i + 1}`
        })
    );

    const results = await Promise.all(issuePromises);

    const successCount = results.filter(r => r.status === 201).length;
    const failCount = results.filter(r => r.status === 400).length;

    // Exactly 5 requests must succeed, and exactly 5 must fail with Insufficient stock
    expect(successCount).toBe(5);
    expect(failCount).toBe(5);

    // Verify balance is exactly 0 (no negative inventory under concurrency)
    const balanceRes = await request(app)
      .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(balanceRes.body.data.onHandQuantity).toBe(0);
    expect(balanceRes.body.data.availableQuantity).toBe(0);

    // Verify movement ledger has exactly 6 records: 1 receipt + 5 successful issues
    const cardRes = await request(app)
      .get(`/api/v1/inventory/stock-card/${variantId}?warehouseId=${warehouseId}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(cardRes.body.data).toHaveLength(6);
    expect(cardRes.body.data[5].runningBalance).toBe(0);
  });
});

