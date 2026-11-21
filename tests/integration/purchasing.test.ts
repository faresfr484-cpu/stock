import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Purchasing & Suppliers Full Lifecycle Integration Tests', () => {
  let token: string;
  let warehouseId: string;
  let departmentId: string;
  let variantId: string;
  let supplierId: string;

  beforeAll(async () => {
    // 1. Onboard tenant
    const onboardRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Global Heavy Machinery',
        tenantCode: 'global-heavy-machinery',
        ownerEmail: 'purchasing-head@globalmachinery.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Gregory',
        ownerLastName: 'Purchaser',
        plan: 'pro'
      });
    token = onboardRes.body.data.tokens.accessToken;

    // 2. Create Warehouse
    const whRes = await request(app)
      .post('/api/v1/warehouses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Receiving Dock 1',
        code: 'WH-RCV-01',
        capacitySqFt: 40000
      });
    warehouseId = whRes.body.data._id;

    // 3. Get or create Department for PRs
    const deptRes = await request(app)
      .get('/api/v1/departments')
      .set('Authorization', `Bearer ${token}`);
    departmentId = (deptRes.body.data || deptRes.body.departments)[0]._id;

    // 4. Create Product with Variant
    const prodRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Heavy Duty Hex Bolt M12',
        code: 'BOLT-M12',
        type: 'raw_material',
        baseUom: 'piece',
        reorderPoint: 20,
        minStock: 10,
        variants: [
          {
            sku: 'BOLT-M12-100',
            name: 'Hex Bolt M12x100mm Grade 8.8',
            sellingPrice: 5.0
          }
        ]
      });
    variantId = prodRes.body.data.variants[0]._id;
  });

  describe('Suppliers Management', () => {
    it('creates a new supplier with contact and payment terms', async () => {
      const res = await request(app)
        .post('/api/v1/purchasing/suppliers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Apex Fasteners Corp',
          code: 'SUP-APEX-01',
          email: 'sales@apexfasteners.com',
          phone: '+1-555-0199',
          currency: 'USD',
          paymentTerms: 'Net 30',
          leadTimeDays: 5,
          contactPerson: {
            name: 'Sarah Connor',
            email: 'sconnor@apexfasteners.com'
          }
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.code).toBe('SUP-APEX-01');
      expect(res.body.data.score.overallScore).toBe(100);
      supplierId = res.body.data._id;
    });

    it('rejects duplicate supplier code with 409 Conflict', async () => {
      const res = await request(app)
        .post('/api/v1/purchasing/suppliers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Duplicate Apex',
          code: 'SUP-APEX-01',
          email: 'dup@apex.com'
        })
        .expect(409);

      expect(res.body.success).toBe(false);
    });

    it('lists suppliers with search and pagination', async () => {
      const res = await request(app)
        .get('/api/v1/purchasing/suppliers?search=Apex')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.suppliers.length).toBeGreaterThanOrEqual(1);
      expect(res.body.suppliers[0].name).toBe('Apex Fasteners Corp');
    });

    it('updates supplier details', async () => {
      const res = await request(app)
        .patch(`/api/v1/purchasing/suppliers/${supplierId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          paymentTerms: 'Net 45',
          leadTimeDays: 4
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.paymentTerms).toBe('Net 45');
    });
  });

  describe('Supplier Price Lists', () => {
    it('sets pre-negotiated price agreement for product variant', async () => {
      const res = await request(app)
        .post(`/api/v1/purchasing/suppliers/${supplierId}/price-list`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          productVariantId: variantId,
          supplierProductCode: 'AF-M12-100',
          unitPrice: 2.5,
          minOrderQty: 10,
          leadTimeDays: 3,
          currency: 'USD'
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.unitPrice).toBe(2.5);
      expect(res.body.data.minOrderQty).toBe(10);
    });

    it('retrieves price list for variant', async () => {
      const res = await request(app)
        .get(`/api/v1/purchasing/products/variants/${variantId}/prices`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
      expect(res.body.data[0].unitPrice).toBe(2.5);
    });
  });

  describe('Purchase Requests Workflow', () => {
    let prId: string;

    it('creates a draft purchase request from department', async () => {
      const requiredDate = new Date();
      requiredDate.setDate(requiredDate.getDate() + 7);

      const res = await request(app)
        .post('/api/v1/purchasing/purchase-requests')
        .set('Authorization', `Bearer ${token}`)
        .send({
          departmentId,
          requiredDate: requiredDate.toISOString(),
          priority: 'high',
          notes: 'Assembly line bolts replenishment',
          items: [
            {
              productVariantId: variantId,
              requestedQty: 100,
              estimatedUnitCost: 2.5
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.requestNumber).toMatch(/^PR-\d{4}-\d{6}$/);
      expect(res.body.data.status).toBe('draft');
      prId = res.body.data._id;
    });

    it('submits purchase request for approval', async () => {
      const res = await request(app)
        .post(`/api/v1/purchasing/purchase-requests/${prId}/submit`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('pending_approval');
    });

    it('approves purchase request', async () => {
      const res = await request(app)
        .post(`/api/v1/purchasing/purchase-requests/${prId}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .send({ notes: 'Budget approved' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe('approved');
      expect(res.body.data.approvedBy).toBeDefined();
    });
  });

  describe('Purchase Orders, Goods Receipts & 3-Way Matching Workflow', () => {
    let poId: string;
    let grnId: string;

    it('creates a purchase order with calculated tax and totals', async () => {
      const expectedDelivery = new Date();
      expectedDelivery.setDate(expectedDelivery.getDate() + 5);

      const res = await request(app)
        .post('/api/v1/purchasing/purchase-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          supplierId,
          warehouseId,
          expectedDeliveryDate: expectedDelivery.toISOString(),
          paymentTerms: 'Net 30',
          items: [
            {
              productVariantId: variantId,
              orderedQty: 50,
              unitPrice: 2.5,
              taxRate: 10 // 10% VAT
            }
          ],
          notes: 'Standard purchasing contract'
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.orderNumber).toMatch(/^PO-\d{4}-\d{6}$/);
      expect(res.body.data.status).toBe('draft');
      expect(res.body.data.subtotal).toBe(125.0); // 50 * 2.5
      expect(res.body.data.taxTotal).toBe(12.5);  // 10% of 125
      expect(res.body.data.grandTotal).toBe(137.5);
      poId = res.body.data._id;
    });

    it('approves and issues the purchase order', async () => {
      // Approve
      const appRes = await request(app)
        .post(`/api/v1/purchasing/purchase-orders/${poId}/approve`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(appRes.body.data.status).toBe('approved');

      // Issue
      const issueRes = await request(app)
        .post(`/api/v1/purchasing/purchase-orders/${poId}/issue`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(issueRes.body.data.status).toBe('issued');
    });

    it('receives partial delivery (30 of 50 units) and updates stock ledger automatically', async () => {
      const res = await request(app)
        .post(`/api/v1/purchasing/purchase-orders/${poId}/receive`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          deliveryNoteNumber: 'DN-99881',
          items: [
            {
              productVariantId: variantId,
              receivedQty: 30,
              acceptedQty: 30,
              rejectedQty: 0,
              batchNumber: 'BATCH-BOLT-01',
              unitCost: 2.5
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.receiptNumber).toMatch(/^GRN-\d{4}-\d{6}$/);
      expect(res.body.data.stockMovementIds).toHaveLength(1);
      grnId = res.body.data._id;

      // Verify PO transitioned to partially_received
      const poRes = await request(app)
        .get(`/api/v1/purchasing/purchase-orders/${poId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(poRes.body.data.status).toBe('partially_received');
      expect(poRes.body.data.items[0].receivedQty).toBe(30);

      // Verify StockBalance updated in warehouse
      const balRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(balRes.body.data.onHandQuantity).toBe(30);
    });

    it('receives remaining 20 units and marks PO as received', async () => {
      const res = await request(app)
        .post(`/api/v1/purchasing/purchase-orders/${poId}/receive`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          deliveryNoteNumber: 'DN-99882',
          items: [
            {
              productVariantId: variantId,
              receivedQty: 20,
              acceptedQty: 20,
              rejectedQty: 0,
              batchNumber: 'BATCH-BOLT-01',
              unitCost: 2.5
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);

      // Verify PO transitioned to received
      const poRes = await request(app)
        .get(`/api/v1/purchasing/purchase-orders/${poId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(poRes.body.data.status).toBe('received');
      expect(poRes.body.data.items[0].receivedQty).toBe(50);

      // Stock balance is now 50
      const balRes = await request(app)
        .get(`/api/v1/inventory/balances/${variantId}?warehouseId=${warehouseId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(balRes.body.data.onHandQuantity).toBe(50);
    });

    it('creates supplier invoice and executes 3-way matching with status "matched"', async () => {
      const invDate = new Date();
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 30);

      const res = await request(app)
        .post(`/api/v1/purchasing/purchase-orders/${poId}/invoices`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          invoiceNumber: 'INV-APEX-001',
          invoiceDate: invDate.toISOString(),
          dueDate: dueDate.toISOString(),
          items: [
            {
              productVariantId: variantId,
              billedQty: 50,
              unitPrice: 2.5,
              taxRate: 10
            }
          ]
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.systemInvoiceNumber).toMatch(/^PINV-\d{4}-\d{6}$/);
      expect(res.body.data.matchStatus).toBe('matched');
      expect(res.body.data.matchDetails[0].status).toBe('matched');
      expect(res.body.data.matchDetails[0].qtyVariance).toBe(0);
      expect(res.body.data.matchDetails[0].priceVariance).toBe(0);

      // Verify PO transitioned to billed
      const poRes = await request(app)
        .get(`/api/v1/purchasing/purchase-orders/${poId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(poRes.body.data.status).toBe('billed');
    });

    it('detects quantity variance in 3-way matching when billed exceeds received', async () => {
      // 1. Create a second PO for 20 units
      const expDelivery = new Date();
      expDelivery.setDate(expDelivery.getDate() + 3);

      const po2Res = await request(app)
        .post('/api/v1/purchasing/purchase-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          supplierId,
          warehouseId,
          expectedDeliveryDate: expDelivery.toISOString(),
          items: [{ productVariantId: variantId, orderedQty: 20, unitPrice: 2.5 }]
        });
      const po2Id = po2Res.body.data._id;

      await request(app).post(`/api/v1/purchasing/purchase-orders/${po2Id}/approve`).set('Authorization', `Bearer ${token}`);
      await request(app).post(`/api/v1/purchasing/purchase-orders/${po2Id}/issue`).set('Authorization', `Bearer ${token}`);

      // 2. Only receive 10 units
      await request(app)
        .post(`/api/v1/purchasing/purchase-orders/${po2Id}/receive`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          items: [{ productVariantId: variantId, receivedQty: 10, acceptedQty: 10 }]
        });

      // 3. Invoice attempts to bill for 20 units
      const invRes = await request(app)
        .post(`/api/v1/purchasing/purchase-orders/${po2Id}/invoices`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          invoiceNumber: 'INV-OVERBILL-01',
          invoiceDate: new Date().toISOString(),
          dueDate: new Date().toISOString(),
          items: [{ productVariantId: variantId, billedQty: 20, unitPrice: 2.5 }]
        })
        .expect(201);

      expect(invRes.body.data.matchStatus).toBe('quantity_variance');
      expect(invRes.body.data.matchDetails[0].status).toBe('quantity_variance');
      expect(invRes.body.data.matchDetails[0].qtyVariance).toBe(10); // Invoiced 20 vs Received 10
    });
  });

  describe('Auto-Suggest Purchase Orders from Reorder Points', () => {
    it('analyzes inventory stock and suggests POs for items below reorder point', async () => {
      const gskCode = `GSK-${Date.now()}`;
      const gskSku = `SKU-GSK-${Date.now()}`;
      // Create a variant with zero stock and reorderPoint = 30
      const prodRes = await request(app)
        .post('/api/v1/products')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Critical Steel Gasket',
          code: gskCode,
          type: 'raw_material',
          baseUom: 'piece',
          reorderPoint: 30,
          variants: [
            {
              sku: gskSku,
              name: 'Standard Gasket',
              sellingPrice: 15.0
            }
          ]
        })
        .expect(201);
      const gskVariantId = prodRes.body.data.variants[0]._id;

      // Add supplier price agreement for this gasket
      await request(app)
        .post(`/api/v1/purchasing/suppliers/${supplierId}/price-list`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          productVariantId: gskVariantId,
          unitPrice: 8.0,
          minOrderQty: 1
        });

      // Query auto-suggest endpoint
      const suggestRes = await request(app)
        .get('/api/v1/purchasing/auto-suggest')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      expect(suggestRes.body.success).toBe(true);
      expect(suggestRes.body.data.length).toBeGreaterThanOrEqual(1);

      const supplierGroup = suggestRes.body.data.find(
        (g: any) => g.supplier.name === 'Apex Fasteners Corp'
      );
      expect(supplierGroup).toBeDefined();

      const suggestedItem = supplierGroup.items.find(
        (it: any) => it.sku === gskSku
      );
      expect(suggestedItem).toBeDefined();
      expect(suggestedItem.suggestedQty).toBeGreaterThanOrEqual(30);
      expect(suggestedItem.unitPrice).toBe(8.0);
    });
  });
});
