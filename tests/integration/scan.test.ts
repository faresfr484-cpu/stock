import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Barcode & Mobile Scan Integration Tests', () => {
  let token: string;
  let warehouseId: string;
  let variantId: string;
  const sku = 'SCAN-TEST-SKU';
  const barcode = '7890123456789';

  beforeAll(async () => {
    // 1. Onboard tenant
    const onboardRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Smart Barcode Factory',
        tenantCode: 'smart-barcode-factory',
        ownerEmail: 'scanner-lead@barcodefactory.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Sam',
        ownerLastName: 'Scanner',
        plan: 'pro'
      });
    token = onboardRes.body.data.tokens.accessToken;

    // 2. Create Warehouse
    const whRes = await request(app)
      .post('/api/v1/warehouses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Barcode Scanning Depot',
        code: 'WH-SCAN-01'
      });
    warehouseId = whRes.body.data._id;

    // 3. Create Product Variant with SKU and Barcode
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Industrial Scanner Widget',
        code: 'WIDGET-SCAN-01',
        type: 'finished_good',
        baseUom: 'piece',
        variants: [
          {
            sku,
            barcode,
            name: 'Industrial Widget Model X',
            sellingPrice: 75.0
          }
        ]
      });
    variantId = prodRes.body.data.variants[0]._id;
  });

  describe('Barcode Image & PDF Generation Endpoints', () => {
    it('generates Code128 barcode image (PNG)', async () => {
      const res = await request(app)
        .get(`/api/v1/barcode/product/${variantId}?format=png`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.headers['content-type']).toBe('image/png');
      expect(res.body.length).toBeGreaterThan(100);
    });

    it('generates EAN-13 barcode image (PNG)', async () => {
      const res = await request(app)
        .get(`/api/v1/barcode/ean/${variantId}?format=png`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.headers['content-type']).toBe('image/png');
      expect(res.body.length).toBeGreaterThan(100);
    });

    it('generates QR code image for entity', async () => {
      const res = await request(app)
        .get(`/api/v1/barcode/qr/warehouse/${warehouseId}?format=png`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.headers['content-type']).toBe('image/png');
      expect(res.body.length).toBeGreaterThan(100);
    });

    it('generates printable multi-label PDF sheet', async () => {
      const res = await request(app)
        .post('/api/v1/barcode/labels')
        .set('Authorization', `Bearer ${token}`)
        .send({
          items: [
            { text: sku, type: 'code128', label: 'Scanner Widget X' },
            { text: barcode, type: 'ean13', label: 'EAN Barcode' }
          ],
          options: {
            labelsPerRow: 2,
            labelWidthMm: 80,
            labelHeightMm: 45
          }
        })
        .expect(200);

      expect(res.headers['content-type']).toBe('application/pdf');
      const pdfHeader = res.body.slice(0, 4).toString('utf-8');
      expect(pdfHeader).toBe('%PDF');
    });
  });

  describe('Universal Scan Resolver (GET /scan/:code)', () => {
    it('resolves product variant by SKU and returns current stock', async () => {
      const res = await request(app)
        .get(`/api/v1/scan/${sku}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.entityType).toBe('product_variant');
      expect(res.body.data.entity.sku).toBe(sku);
      expect(res.body.data.currentStock).toBeDefined();
    });

    it('resolves product variant by Barcode', async () => {
      const res = await request(app)
        .get(`/api/v1/scan/${barcode}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.entityType).toBe('product_variant');
      expect(res.body.data.entity.barcode).toBe(barcode);
    });

    it('returns 404 for unknown barcode or SKU', async () => {
      const res = await request(app)
        .get('/api/v1/scan/NON-EXISTENT-CODE-999')
        .set('Authorization', `Bearer ${token}`)
        .expect(404);

      expect(res.body.success).toBe(false);
    });
  });

  describe('Scan Actions (Receive, Issue, Count, Bulk)', () => {
    it('performs scan-based stock receipt (POST /scan/receive)', async () => {
      const res = await request(app)
        .post('/api/v1/scan/receive')
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: sku,
          warehouseId,
          quantity: 30,
          unitCost: 40.0,
          notes: 'Received via handheld mobile scanner'
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.type).toBe('RECEIPT');
      expect(res.body.data.balanceAfter).toBe(30);
    });

    it('performs scan-based stock issue (POST /scan/issue)', async () => {
      const res = await request(app)
        .post('/api/v1/scan/issue')
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: sku,
          warehouseId,
          quantity: 10,
          notes: 'Issued via scanner'
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.type).toBe('ISSUE');
      expect(res.body.data.balanceAfter).toBe(20);
    });

    it('performs stocktake count reconciliation (POST /scan/count)', async () => {
      // System currently has 20 units. Physical stocktake counts 23 (+3 difference)
      const res = await request(app)
        .post('/api/v1/scan/count')
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: sku,
          warehouseId,
          countedQuantity: 23,
          notes: 'Quarterly inventory count'
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.variance).toBe(3);
      expect(res.body.data.newOnHand).toBe(23);

      // Verify balance is now 23
      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(23);
    });

    it('processes bulk offline-queued scans with per-item reporting (POST /scan/bulk)', async () => {
      const res = await request(app)
        .post('/api/v1/scan/bulk')
        .set('Authorization', `Bearer ${token}`)
        .send({
          scans: [
            {
              action: 'receive',
              code: sku,
              warehouseId,
              quantity: 5,
              unitCost: 40,
              idempotencyKey: 'BULK-ITEM-1'
            },
            {
              action: 'issue',
              code: sku,
              warehouseId,
              quantity: 2,
              idempotencyKey: 'BULK-ITEM-2'
            },
            {
              action: 'receive',
              code: 'INVALID-CODE-XYZ',
              warehouseId,
              quantity: 1,
              idempotencyKey: 'BULK-ITEM-3'
            }
          ]
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.summary.total).toBe(3);
      expect(res.body.summary.successful).toBe(2);
      expect(res.body.summary.failed).toBe(1);

      expect(res.body.data[0].success).toBe(true);
      expect(res.body.data[1].success).toBe(true);
      expect(res.body.data[2].success).toBe(false);
      expect(res.body.data[2].error).toBeDefined();

      // Final balance: 23 + 5 - 2 = 26
      const balanceRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(balanceRes.body.data.onHandQuantity).toBe(26);
    });
  });
});

