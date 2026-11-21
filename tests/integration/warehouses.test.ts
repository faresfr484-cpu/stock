import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Warehouses & Transfers Integration Tests', () => {
  let token: string;
  let sourceWhId: string;
  let targetWhId: string;
  let locationId: string;
  let variantId: string;

  beforeAll(async () => {
    // 1. Onboard tenant
    const onboardRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Logistics Central Factory',
        tenantCode: 'logistics-central',
        ownerEmail: 'wh-manager@logistics.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Leo',
        ownerLastName: 'Logistics',
        plan: 'pro'
      });
    token = onboardRes.body.data.tokens.accessToken;

    // 2. Create product variant for stock transfers
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Bearing Unit 50mm',
        code: 'BRG-50MM',
        type: 'finished_good',
        baseUom: 'piece',
        variants: [
          {
            sku: 'BRG-50MM-STD',
            name: 'Standard Bearing 50mm',
            sellingPrice: 30.0
          }
        ]
      });
    variantId = prodRes.body.data.variants[0]._id;
  });

  describe('Warehouse CRUD', () => {
    it('creates source warehouse and target warehouse', async () => {
      // Create Source Warehouse
      const res1 = await request(app)
        .post('/api/v1/warehouses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Main Factory Warehouse',
          code: 'WH-MAIN',
          address: 'Building A, Industrial Area',
          capacitySqFt: 50000
        })
        .expect(201);

      expect(res1.body.success).toBe(true);
      expect(res1.body.data.code).toBe('WH-MAIN');
      sourceWhId = res1.body.data._id;

      // Create Target Warehouse
      const res2 = await request(app)
        .post('/api/v1/warehouses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Distribution Hub Warehouse',
          code: 'WH-DIST',
          address: 'Port Logistics Park',
          capacitySqFt: 30000
        })
        .expect(201);

      expect(res2.body.success).toBe(true);
      expect(res2.body.data.code).toBe('WH-DIST');
      targetWhId = res2.body.data._id;
    });

    it('rejects duplicate warehouse code', async () => {
      const res = await request(app)
        .post('/api/v1/warehouses')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Duplicate Code WH',
          code: 'WH-MAIN'
        })
        .expect(409);

      expect(res.body.success).toBe(false);
    });

    it('lists warehouses with pagination and search', async () => {
      const res = await request(app)
        .get('/api/v1/warehouses?search=Main')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].code).toBe('WH-MAIN');
    });

    it('updates warehouse information', async () => {
      const res = await request(app)
        .patch(`/api/v1/warehouses/${sourceWhId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          capacitySqFt: 60000
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.capacitySqFt).toBe(60000);
    });
  });

  describe('Locations inside Warehouse', () => {
    it('creates a location inside a warehouse', async () => {
      const res = await request(app)
        .post(`/api/v1/warehouses/${sourceWhId}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: 'A1-R01-B01',
          zone: 'Zone A',
          aisle: 'Aisle 1',
          rack: 'Rack 1',
          bin: 'Bin 1',
          type: 'standard'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe('A1-R01-B01');
      locationId = res.body.data._id;
    });

    it('rejects duplicate location code within the same warehouse', async () => {
      const res = await request(app)
        .post(`/api/v1/warehouses/${sourceWhId}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: 'A1-R01-B01',
          zone: 'Zone A'
        })
        .expect(409);

      expect(res.body.success).toBe(false);
    });

    it('allows same location code in a different warehouse', async () => {
      const res = await request(app)
        .post(`/api/v1/warehouses/${targetWhId}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: 'A1-R01-B01',
          zone: 'Zone A'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
    });

    it('lists locations of a warehouse', async () => {
      const res = await request(app)
        .get(`/api/v1/warehouses/${sourceWhId}/locations`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Inter-Warehouse Stock Transfer Workflow', () => {
    let transferId: string;

    it('initializes stock in source warehouse via RECEIPT movement', async () => {
      const res = await request(app)
        .post('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`)
        .send({
          type: 'RECEIPT',
          variantId,
          warehouseId: sourceWhId,
          locationId,
          quantity: 20,
          unitCost: 15.0,
          notes: 'Initial stock for transfer testing'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.balanceAfter).toBe(20);
    });

    it('creates a draft stock transfer between source and target warehouses', async () => {
      const res = await request(app)
        .post('/api/v1/warehouses/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          sourceWarehouseId: sourceWhId,
          targetWarehouseId: targetWhId,
          notes: 'Inter-warehouse stock rebalance',
          items: [
            {
              productVariantId: variantId,
              requestedQty: 10,
              sourceLocationId: locationId
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.transferNumber).toMatch(/^TRF-\d{4}-\d{6}$/);
      transferId = res.body.data._id;
    });

    it('dispatches the transfer and deducts stock from source warehouse atomically', async () => {
      const res = await request(app)
        .post(`/api/v1/warehouses/transfers/${transferId}/dispatch`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('in_transit');
      expect(res.body.data.dispatchedAt).toBeDefined();

      // Verify source warehouse balance decreased from 20 to 10
      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${sourceWhId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(10);
    });

    it('partially receives the transfer (6 of 10 items)', async () => {
      const res = await request(app)
        .post(`/api/v1/warehouses/transfers/${transferId}/receive`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          items: [
            {
              variantId,
              receivedQty: 6
            }
          ]
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('partially_received');

      // Verify target warehouse received 6 units
      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${targetWhId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(6);
    });

    it('receives the remaining 4 items and marks transfer as received', async () => {
      const res = await request(app)
        .post(`/api/v1/warehouses/transfers/${transferId}/receive`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          items: [
            {
              variantId,
              receivedQty: 4
            }
          ]
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('received');
      expect(res.body.data.receivedAt).toBeDefined();

      // Verify target warehouse total is now 10 units
      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${targetWhId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(10);
    });

    it('cancels a transfer only when in draft status', async () => {
      // Create a draft transfer
      const draftRes = await request(app)
        .post('/api/v1/warehouses/transfers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          sourceWarehouseId: sourceWhId,
          targetWarehouseId: targetWhId,
          items: [{ productVariantId: variantId, requestedQty: 2 }]
        })
        .expect(201);

      const cancelDraftId = draftRes.body.data._id;

      // Cancel it
      const cancelRes = await request(app)
        .post(`/api/v1/warehouses/transfers/${cancelDraftId}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(cancelRes.body.success).toBe(true);
      expect(cancelRes.body.data.status).toBe('cancelled');

      // Cannot cancel an already completed transfer
      await request(app)
        .post(`/api/v1/warehouses/transfers/${transferId}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .expect(400);
    });
  });
});

