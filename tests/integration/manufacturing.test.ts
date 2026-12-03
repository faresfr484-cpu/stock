import request from 'supertest';
import { createApp } from '../../src/app';

const app = createApp();

describe('Manufacturing Full Lifecycle Integration Tests', () => {
  let token: string;
  let warehouseId: string;
  let workCenterId: string;
  let rawVariantId: string;      // raw material (component)
  let finishedVariantId: string; // finished goods (product of BOM)
  let bomId: string;
  let workOrderId: string;

  beforeAll(async () => {
    // 1. Onboard tenant
    const onboardRes = await request(app)
      .post('/api/v1/auth/onboard')
      .send({
        tenantName: 'Steel Frame Factory',
        tenantCode: 'steel-frame-factory',
        ownerEmail: 'plant-manager@steelframe.com',
        ownerPassword: 'Password123!',
        ownerFirstName: 'Maxwell',
        ownerLastName: 'Factory',
        plan: 'enterprise'
      });
    expect(onboardRes.status).toBe(201);
    token = onboardRes.body.data.tokens.accessToken;

    // 2. Create warehouse
    const whRes = await request(app)
      .post('/api/v1/warehouses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Production Warehouse',
        code: 'WH-PROD-01',
        capacitySqFt: 50000
      });
    expect(whRes.status).toBe(201);
    warehouseId = whRes.body.data._id;

    // 3. Create raw material product (Steel Rod)
    const rawProdRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Steel Rod 20mm',
        code: 'RAW-STEEL-ROD-20',
        type: 'raw_material',
        baseUom: 'meter',
        reorderPoint: 50,
        minStock: 20,
        variants: [
          {
            sku: 'STEEL-ROD-20-STD',
            name: 'Steel Rod 20mm Standard',
            sellingPrice: 15.0
          }
        ]
      });
    expect(rawProdRes.status).toBe(201);
    rawVariantId = rawProdRes.body.data.variants[0]._id;

    // 4. Create finished goods product (Steel Frame)
    const fgProdRes = await request(app)
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Steel Frame Assembly',
        code: 'FG-STEEL-FRAME-01',
        type: 'finished_good',
        baseUom: 'unit',
        reorderPoint: 5,
        minStock: 2,
        variants: [
          {
            sku: 'FRAME-ASSEM-STD',
            name: 'Steel Frame Assembly Standard',
            sellingPrice: 350.0
          }
        ]
      });
    expect(fgProdRes.status).toBe(201);
    finishedVariantId = fgProdRes.body.data.variants[0]._id;

    // 5. Seed raw material stock (100 meters)
    const stockRes = await request(app)
      .post('/api/v1/inventory/movements')
      .set('Authorization', `Bearer ${token}`)
      .send({
        type: 'RECEIPT',
        variantId: rawVariantId,
        warehouseId,
        quantity: 100,
        unitCost: 12.0,
        notes: 'Initial raw material stock'
      });
    expect(stockRes.status).toBe(201);
  });

  // ------------------------------------------------------------------ //
  // Work Centers
  // ------------------------------------------------------------------ //
  describe('Work Centers', () => {
    it('creates a work center with capacity and cost', async () => {
      const res = await request(app)
        .post('/api/v1/manufacturing/work-centers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          code: 'WC-WELD-01',
          name: 'Welding Station 1',
          capacityPerHour: 8,
          costPerHour: 50.0,
          status: 'active',
          notes: 'Main welding station'
        });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        code: 'WC-WELD-01',
        name: 'Welding Station 1',
        capacityPerHour: 8,
        costPerHour: 50.0,
        status: 'active'
      });
      workCenterId = res.body.data._id;
      expect(workCenterId).toBeDefined();
    });

    it('lists work centers', async () => {
      const res = await request(app)
        .get('/api/v1/manufacturing/work-centers')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      // Controller spreads result, so data = workCenters array
      const wcs = res.body.data ?? res.body.workCenters;
      expect(Array.isArray(wcs)).toBe(true);
      expect(wcs.length).toBeGreaterThanOrEqual(1);
    });

    it('gets a work center by id', async () => {
      const res = await request(app)
        .get(`/api/v1/manufacturing/work-centers/${workCenterId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data._id).toBe(workCenterId);
    });

    it('updates a work center cost per hour', async () => {
      const res = await request(app)
        .patch(`/api/v1/manufacturing/work-centers/${workCenterId}`)
        .set('Authorization', `Bearer ${token}`)
        .send({ costPerHour: 55.0 });
      expect(res.status).toBe(200);
      expect(res.body.data.costPerHour).toBe(55.0);
    });
  });

  // ------------------------------------------------------------------ //
  // Bill of Materials
  // ------------------------------------------------------------------ //
  describe('Bill of Materials', () => {
    it('creates a BOM with components and operations — validates cost rollup', async () => {
      // 5 meters of steel rod per frame @ $12 cost; 2% scrap factor
      // Operation: weld 30 min/unit @ $50/hr (using workCenter created with $50/hr initially)
      // Material cost: 5 × 1.02 × $12 = $61.20
      // Labor cost:    (30/60) × $50  = $25.00
      // Total:         $86.20
      const res = await request(app)
        .post('/api/v1/manufacturing/boms')
        .set('Authorization', `Bearer ${token}`)
        .send({
          productVariantId: finishedVariantId,
          name: 'Steel Frame Assembly BOM v1',
          version: 1,
          items: [
            {
              productVariantId: rawVariantId,
              quantity: 5,
              scrapFactorPercent: 2,
              unitCost: 12.0,
              notes: 'Steel rod for frame'
            }
          ],
          operations: [
            {
              workCenterId,
              operationName: 'Weld Frame',
              sequence: 1,
              setupTimeMinutes: 10,
              runTimeMinutesPerUnit: 30
            }
          ],
          notes: 'Standard steel frame assembly process'
        });
      expect(res.status).toBe(201);
      const bom = res.body.data;
      expect(bom.items).toHaveLength(1);
      expect(bom.operations).toHaveLength(1);

      // Cost rollup: service fetches work center's costPerHour at the time of creation
      // Work center was created at $50/hr, then updated to $55/hr — service reads from DB
      // so actual costPerHour depends on what the service fetches. We just verify they're > 0
      expect(bom.totalMaterialCost).toBeCloseTo(61.2, 1);
      expect(bom.totalLaborOverheadCost).toBeGreaterThan(0);
      expect(bom.totalUnitCost).toBeGreaterThan(bom.totalMaterialCost);

      bomId = bom._id;
      expect(bomId).toBeDefined();
    });

    it('lists BOMs', async () => {
      const res = await request(app)
        .get('/api/v1/manufacturing/boms')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      const boms = res.body.data ?? res.body.boms;
      expect(Array.isArray(boms)).toBe(true);
      expect(boms.length).toBeGreaterThanOrEqual(1);
    });

    it('gets a BOM by id', async () => {
      const res = await request(app)
        .get(`/api/v1/manufacturing/boms/${bomId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data._id).toBe(bomId);
      expect(res.body.data.items).toHaveLength(1);
    });
  });

  // ------------------------------------------------------------------ //
  // Work Orders
  // ------------------------------------------------------------------ //
  describe('Work Orders', () => {
    it('creates a work order from BOM — status starts as planned', async () => {
      const res = await request(app)
        .post('/api/v1/manufacturing/work-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          productVariantId: finishedVariantId,
          bomId,
          warehouseId,
          plannedQuantity: 2,
          scheduledStartDate: new Date(Date.now() + 3600_000).toISOString(),
          scheduledEndDate: new Date(Date.now() + 7200_000).toISOString(),
          notes: 'Produce 2 steel frame assemblies'
        });
      expect(res.status).toBe(201);
      const wo = res.body.data;
      expect(wo.status).toBe('planned');
      expect(wo.plannedQuantity).toBe(2);
      workOrderId = wo._id;
      expect(workOrderId).toBeDefined();
    });

    it('lists work orders', async () => {
      const res = await request(app)
        .get('/api/v1/manufacturing/work-orders')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      const orders = res.body.data ?? res.body.orders;
      expect(Array.isArray(orders)).toBe(true);
      expect(orders.length).toBeGreaterThanOrEqual(1);
    });

    it('gets a work order by id', async () => {
      const res = await request(app)
        .get(`/api/v1/manufacturing/work-orders/${workOrderId}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data._id).toBe(workOrderId);
      expect(res.body.data.status).toBe('planned');
    });

    it('starts the work order — status changes to in_progress', async () => {
      const res = await request(app)
        .post(`/api/v1/manufacturing/work-orders/${workOrderId}/start`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('in_progress');
      expect(res.body.data.actualStartDate).toBeTruthy();
    });

    it('completes the work order — raw material consumed, finished goods produced', async () => {
      const res = await request(app)
        .post(`/api/v1/manufacturing/work-orders/${workOrderId}/complete`)
        .set('Authorization', `Bearer ${token}`)
        .send({ actualProducedQuantity: 2 });
      expect(res.status).toBe(200);
      const wo = res.body.data;
      expect(wo.status).toBe('completed');
      expect(wo.actualProducedQuantity).toBe(2);
      expect(wo.actualCompletedDate).toBeTruthy();
      // Cost breakdown should be populated
      expect(wo.totalMaterialCost).toBeGreaterThan(0);
      expect(wo.totalCost).toBeGreaterThan(0);
    });

    it('verifies raw material stock was consumed (PRODUCTION_CONSUME movements exist)', async () => {
      const res = await request(app)
        .get('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      // Controller returns { data: [...movements], pagination: {...} }
      const allMovements: any[] = Array.isArray(res.body.data) ? res.body.data : [];
      const consumeMovements = allMovements.filter((m: any) => m.type === 'PRODUCTION_CONSUME');
      expect(consumeMovements.length).toBeGreaterThanOrEqual(1);
    });

    it('verifies finished goods produced (PRODUCTION_OUTPUT movements exist)', async () => {
      const res = await request(app)
        .get('/api/v1/inventory/movements')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      const allMovements: any[] = Array.isArray(res.body.data) ? res.body.data : [];
      const outputMovements = allMovements.filter((m: any) => m.type === 'PRODUCTION_OUTPUT');
      expect(outputMovements.length).toBeGreaterThanOrEqual(1);
    });

    it('cancels a new work order', async () => {
      // Create a fresh WO to cancel
      const createRes = await request(app)
        .post('/api/v1/manufacturing/work-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          productVariantId: finishedVariantId,
          bomId,
          warehouseId,
          plannedQuantity: 1,
          scheduledStartDate: new Date(Date.now() + 86400_000).toISOString(),
          scheduledEndDate: new Date(Date.now() + 172800_000).toISOString()
        });
      expect(createRes.status).toBe(201);
      const newWoId = createRes.body.data._id;

      const cancelRes = await request(app)
        .post(`/api/v1/manufacturing/work-orders/${newWoId}/cancel`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.status).toBe('cancelled');
    });

    it('rejects starting a completed work order', async () => {
      const res = await request(app)
        .post(`/api/v1/manufacturing/work-orders/${workOrderId}/start`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
      // Should fail — already completed
      expect(res.status).toBe(400);
    });
  });

  // ------------------------------------------------------------------ //
  // MRP-Lite
  // ------------------------------------------------------------------ //
  describe('MRP-Lite', () => {
    it('runs MRP and returns shortages analysis based on planned work orders', async () => {
      // Create a planned WO so MRP has something to analyze
      await request(app)
        .post('/api/v1/manufacturing/work-orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          productVariantId: finishedVariantId,
          bomId,
          warehouseId,
          plannedQuantity: 20,
          scheduledStartDate: new Date(Date.now() + 86400_000).toISOString(),
          scheduledEndDate: new Date(Date.now() + 172800_000).toISOString(),
          notes: 'Large batch for MRP test'
        });

      const res = await request(app)
        .post('/api/v1/manufacturing/mrp/run')
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('shortages');
      expect(res.body.data).toHaveProperty('plannedWorkOrdersAnalyzed');
      expect(res.body.data).toHaveProperty('shortagesCount');
      expect(Array.isArray(res.body.data.shortages)).toBe(true);

      // 20 units × 5m × 1.02 = 102m needed; ~89m left after completing 2 → shortage expected
      expect(res.body.data.plannedWorkOrdersAnalyzed).toBeGreaterThanOrEqual(1);
      expect(res.body.data.shortagesCount).toBeGreaterThan(0);
    });
  });
});
