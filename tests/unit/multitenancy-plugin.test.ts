import mongoose, { Schema, model } from 'mongoose';
import { multiTenancyPlugin } from '../../src/core/tenant/mongoose-multitenancy.plugin';
import { runWithTenantContext, runWithBypassTenant } from '../../src/core/tenant/tenant-context';
import { TenantIsolationViolationError } from '../../src/core/errors/app-error';

interface ITestItem {
  name: string;
  tenantId: mongoose.Types.ObjectId;
}

const testItemSchema = new Schema<ITestItem>({
  name: { type: String, required: true }
});
testItemSchema.plugin(multiTenancyPlugin);

const TestItemModel = model<ITestItem>('TestItem', testItemSchema);

describe('Mongoose Multi-Tenancy Plugin Unit Tests', () => {
  beforeEach(async () => {
    await runWithBypassTenant(async () => {
      await TestItemModel.deleteMany({});
    });
  });

  it('automatically stamps doc.tenantId from active tenant context on save', async () => {
    const tenant1Id = new mongoose.Types.ObjectId().toString();

    await runWithTenantContext({ tenantId: tenant1Id }, async () => {
      const doc = new TestItemModel({ name: 'Widget Alpha' });
      await doc.save();

      expect(doc.tenantId).toBeDefined();
      expect(doc.tenantId.toString()).toBe(tenant1Id);
    });
  });

  it('fails to save document when no tenant context is active', async () => {
    const doc = new TestItemModel({ name: 'Widget Without Tenant' });
    await expect(doc.save()).rejects.toThrow(TenantIsolationViolationError);
  });

  it('automatically isolates find queries to the active tenant', async () => {
    const tenant1Id = new mongoose.Types.ObjectId().toString();
    const tenant2Id = new mongoose.Types.ObjectId().toString();

    // Insert item under tenant 1
    await runWithTenantContext({ tenantId: tenant1Id }, async () => {
      const doc1 = new TestItemModel({ name: 'Tenant 1 Secret Item' });
      await doc1.save();
    });

    // Insert item under tenant 2
    await runWithTenantContext({ tenantId: tenant2Id }, async () => {
      const doc2 = new TestItemModel({ name: 'Tenant 2 Public Item' });
      await doc2.save();
    });

    // Query from tenant 1 context
    await runWithTenantContext({ tenantId: tenant1Id }, async () => {
      const items = await TestItemModel.find();
      expect(items.length).toBe(1);
      expect(items[0].name).toBe('Tenant 1 Secret Item');
      expect(items[0].tenantId.toString()).toBe(tenant1Id);
    });

    // Query from tenant 2 context
    await runWithTenantContext({ tenantId: tenant2Id }, async () => {
      const items = await TestItemModel.find();
      expect(items.length).toBe(1);
      expect(items[0].name).toBe('Tenant 2 Public Item');
      expect(items[0].tenantId.toString()).toBe(tenant2Id);
    });
  });

  it('throws TenantIsolationViolationError if query explicitly requests another tenantId', async () => {
    const tenant1Id = new mongoose.Types.ObjectId().toString();
    const tenant2Id = new mongoose.Types.ObjectId().toString();

    await runWithTenantContext({ tenantId: tenant1Id }, async () => {
      await expect(
        TestItemModel.find({ tenantId: new mongoose.Types.ObjectId(tenant2Id) })
      ).rejects.toThrow(TenantIsolationViolationError);
    });
  });

  it('automatically injects $match tenantId at index 0 of aggregation pipelines', async () => {
    const tenant1Id = new mongoose.Types.ObjectId().toString();
    const tenant2Id = new mongoose.Types.ObjectId().toString();

    await runWithTenantContext({ tenantId: tenant1Id }, async () => {
      await TestItemModel.create([
        { name: 'Agg Item 1' },
        { name: 'Agg Item 2' }
      ]);
    });

    await runWithTenantContext({ tenantId: tenant2Id }, async () => {
      await TestItemModel.create([{ name: 'Agg Item 3' }]);
    });

    await runWithTenantContext({ tenantId: tenant1Id }, async () => {
      const results = await TestItemModel.aggregate([
        { $group: { _id: '$tenantId', total: { $sum: 1 } } }
      ]);

      expect(results.length).toBe(1);
      expect(results[0]._id.toString()).toBe(tenant1Id);
      expect(results[0].total).toBe(2);
    });
  });

  it('allows system bypass to read cross-tenant records', async () => {
    const tenant1Id = new mongoose.Types.ObjectId().toString();
    const tenant2Id = new mongoose.Types.ObjectId().toString();

    await runWithTenantContext({ tenantId: tenant1Id }, async () => {
      await new TestItemModel({ name: 'Bypass Item 1' }).save();
    });
    await runWithTenantContext({ tenantId: tenant2Id }, async () => {
      await new TestItemModel({ name: 'Bypass Item 2' }).save();
    });

    await runWithBypassTenant(async () => {
      const allItems = await TestItemModel.find();
      expect(allItems.length).toBe(2);
    });
  });
});
