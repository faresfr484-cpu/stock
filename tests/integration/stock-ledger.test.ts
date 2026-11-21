import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Stock Ledger & Balances Integration Tests', () => {
  let token: string;
  let warehouseId: string;
  let variantId: string;

  beforeAll(async () => {
    // 1. Onboard tenant
    const onboardRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Ledger Engine Factory',
        tenantCode: 'ledger-engine-factory',
        ownerEmail: 'cfo@ledgerengine.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Frank',
        ownerLastName: 'Financial',
        plan: 'pro'
      });
    token = onboardRes.body.data.tokens.accessToken;

    // 2. Create Warehouse
    const whRes = await request(app)
      .post('/api/v1/warehouses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Storage Depot Alpha',
        code: 'DEPOT-A',
        capacitySqFt: 25000
      });
    warehouseId = whRes.body.data._id;

    // 3. Create Product Variant
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Precision Valve V1',
        code: 'VLV-001',
        type: 'finished_good',
        baseUom: 'piece',
        reorderPoint: 15,
        minStock: 10,
        variants: [
          {
            sku: 'VLV-001-STD',
            name: 'Standard Precision Valve',
            sellingPrice: 100.0
          }
        ]
      });
    variantId = prodRes.body.data.variants[0]._id;
  });

  describe('Stock Movement Ledger & Atomic Balance Updates', () => {
    it('records a RECEIPT movement and updates stock balance atomically', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'RECEIPT',
          variantId,
          warehouseId,
          quantity: 25,
          unitCost: 40.0,
          referenceType: 'PO',
          referenceId: 'PO-2026-0001',
          notes: 'Initial PO receipt'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.movementNumber).toMatch(/^MOV-\d{4}-\d{6}$/);
      expect(res.body.data.type).toBe('RECEIPT');
      expect(res.body.data.quantity).toBe(25);
      expect(res.body.data.balanceAfter).toBe(25);

      // Verify balance collection directly
      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(25);
      expect(balanceRes.body.data.availableQuantity).toBe(25);
      expect(balanceRes.body.data.unitCost).toBe(40.0);
    });

    it('records an ISSUE movement and decrements balance', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'ISSUE',
          variantId,
          warehouseId,
          quantity: 10,
          referenceType: 'SO',
          referenceId: 'SO-2026-0001',
          notes: 'Customer dispatch'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.quantity).toBe(-10);
      expect(res.body.data.balanceAfter).toBe(15);

      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(15);
      expect(balanceRes.body.data.availableQuantity).toBe(15);
    });

    it('rejects an ISSUE when requested quantity exceeds available stock', async () => {
      // Currently 15 available, trying to issue 20
      const res = await request(app)
        .post('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'ISSUE',
          variantId,
          warehouseId,
          quantity: 20
        })
        .expect(400);

      expect(res.body.success).toBe(false);

      // Verify balance did not change
      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.availableQuantity).toBe(15);
    });

    it('supports idempotencyKey on movements to prevent double-posting', async () => {
      const idempotencyKey = 'IDEM-TEST-KEY-001';

      // First call
      const res1 = await request(app)
        .post('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'RECEIPT',
          variantId,
          warehouseId,
          quantity: 5,
          unitCost: 50.0,
          idempotencyKey
        })
        .expect(201);

      const movement1Id = res1.body.data._id;
      expect(res1.body.data.balanceAfter).toBe(20);

      // Duplicate call with same idempotencyKey
      const res2 = await request(app)
        .post('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'RECEIPT',
          variantId,
          warehouseId,
          quantity: 5,
          unitCost: 50.0,
          idempotencyKey
        })
        .expect(201);

      // Should return the exact same movement without adding stock twice
      expect(res2.body.data._id).toBe(movement1Id);

      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(20); // Not 25!
    });
  });

  describe('Stock Reservations', () => {
    it('reserves stock and adjusts available quantity while preserving onHand', async () => {
      // Reserve 6 units
      const res = await request(app)
        .post('/api/v1/inventory/reserve')
        .set('Authorization', `Bearer ${token}`)
        .send({
          variantId,
          warehouseId,
          quantity: 6
        })
        .expect(200);

      expect(res.body.success).toBe(true);

      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(20);
      expect(balanceRes.body.data.reservedQuantity).toBe(6);
      expect(balanceRes.body.data.availableQuantity).toBe(14);
    });

    it('releases reserved stock back to available quantity', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/release')
        .set('Authorization', `Bearer ${token}`)
        .send({
          variantId,
          warehouseId,
          quantity: 6
        })
        .expect(200);

      expect(res.body.success).toBe(true);

      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.reservedQuantity).toBe(0);
      expect(balanceRes.body.data.availableQuantity).toBe(20);
    });
  });

  describe('Stock Card & Reconciliation', () => {
    it('returns stock card with running balance for the product variant', async () => {
      const res = await request(app)
        .get(`/api/v1/inventory/stock-card/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(3);
      // Last movement running balance should equal current onHand
      const lastMovement = res.body.data[res.body.data.length - 1];
      expect(lastMovement.runningBalance).toBe(20);
    });

    it('runs balance reconciliation and reports zero drift when balances match ledger', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/reconcile')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.totalDrifts).toBe(0);
      expect(res.body.data.drifts).toHaveLength(0);
    });
  });

  describe('Batch Tracking & Alerts', () => {
    let batchId: string;

    it('creates a batch record with manufacturing and expiry dates', async () => {
      const expiry = new Date();
      expiry.setDate(expiry.getDate() + 15); // Expiring in 15 days

      const res = await request(app)
        .post('/api/v1/inventory/batches')
        .set('Authorization', `Bearer ${token}`)
        .send({
          batchNumber: 'BATCH-2026-X1',
          productVariantId: variantId,
          mfgDate: new Date().toISOString(),
          expiryDate: expiry.toISOString(),
          notes: 'Special formulation batch'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.batchNumber).toBe('BATCH-2026-X1');
      batchId = res.body.data._id;
    });

    it('identifies near-expiry batches within 30-day window', async () => {
      const res = await request(app)
        .get('/api/v1/inventory/near-expiry?days=30')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const batchNumbers = res.body.data.map((b: any) => b.batchNumber);
      expect(batchNumbers).toContain('BATCH-2026-X1');
    });

    it('quarantines a batch and records reason', async () => {
      const res = await request(app)
        .patch(`/api/v1/inventory/batches/${batchId}/quarantine`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          reason: 'Seal integrity check pending'
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.isQuarantined).toBe(true);
      expect(res.body.data.quarantineReason).toBe('Seal integrity check pending');
    });
  });
});

