import mongoose, { Schema, Query, Aggregate } from 'mongoose';
import { getTenantContext, getTenantId } from './tenant-context';
import { TenantIsolationViolationError } from '../errors/app-error';

export interface MultiTenancyPluginOptions {
  tenantIdPath?: string;
  autoIndex?: boolean;
}

export function multiTenancyPlugin(schema: Schema, options: MultiTenancyPluginOptions = {}): void {
  const tenantIdPath = options.tenantIdPath || 'tenantId';

  // 1. Ensure tenantId field is defined on the schema
  if (!schema.path(tenantIdPath)) {
    schema.add({
      [tenantIdPath]: {
        type: Schema.Types.ObjectId,
        ref: 'Tenant',
        required: true,
        index: true
      }
    });
  }

  // 2. Add default compound index with tenantId if autoIndex is enabled or default
  if (options.autoIndex !== false) {
    schema.index({ [tenantIdPath]: 1, createdAt: -1 });
  }

  // 3. Document pre-validate & pre-save hook: auto-set tenantId from context
  schema.pre('validate', function (next) {
    const context = getTenantContext();
    if (context?.bypassTenantContext) {
      return next();
    }

    const currentTenantId = context?.tenantId;

    if (!currentTenantId) {
      return next(new TenantIsolationViolationError('Cannot save tenant-scoped document without an active tenant context'));
    }

    const docTenantId = this.get(tenantIdPath);
    if (!docTenantId) {
      this.set(tenantIdPath, new mongoose.Types.ObjectId(currentTenantId));
    } else if (docTenantId.toString() !== currentTenantId.toString()) {
      return next(
        new TenantIsolationViolationError(
          `Tenant context mismatch: document tenant (${docTenantId}) does not match session tenant (${currentTenantId})`
        )
      );
    }

    next();
  });

  // 4. Query hooks: automatically inject tenantId into filters
  const queryOps: Array<'find' | 'findOne' | 'findOneAndUpdate' | 'updateMany' | 'countDocuments' | 'deleteMany' | 'distinct'> = [
    'find',
    'findOne',
    'findOneAndUpdate',
    'updateMany',
    'countDocuments',
    'deleteMany',
    'distinct'
  ];

  queryOps.forEach(op => {
    schema.pre(op as any, function (this: Query<any, any>, next) {
      const queryOptions = this.getOptions();
      const rawOptions = (this as any).options;
      const context = getTenantContext();

      if (queryOptions?.bypassTenantContext || rawOptions?.bypassTenantContext || context?.bypassTenantContext) {
        return next();
      }

      let currentTenantId: string;
      try {
        currentTenantId = getTenantId();
      } catch (err) {
        return next(err as Error);
      }

      const currentFilter = this.getFilter();
      const filterTenantId = currentFilter[tenantIdPath];

      if (filterTenantId !== undefined) {
        // If query explicitly specified tenantId, verify it matches the authenticated session tenant
        const filterTenantStr = filterTenantId.toString();
        if (filterTenantStr !== currentTenantId) {
          return next(
            new TenantIsolationViolationError(
              `Attempted cross-tenant query: filter tenant (${filterTenantStr}) != session tenant (${currentTenantId})`
            )
          );
        }
      } else {
        // Automatically inject tenantId into filter
        this.where({ [tenantIdPath]: new mongoose.Types.ObjectId(currentTenantId) });
      }

      next();
    });
  });

  // 5. Aggregation hook: inject $match stage at position 0
  schema.pre('aggregate', function (this: Aggregate<any>, next) {
    const aggOptions = (this as any).options || {};
    const context = getTenantContext();

    if (aggOptions.bypassTenantContext || context?.bypassTenantContext) {
      return next();
    }

    let currentTenantId: string;
    try {
      currentTenantId = getTenantId();
    } catch (err) {
      return next(err as Error);
    }

    const pipeline = this.pipeline();
    // Check if pipeline already has $match at stage 0 with tenantId
    const firstStage = pipeline.length > 0 ? (pipeline[0] as any) : null;
    if (firstStage && firstStage.$match && firstStage.$match[tenantIdPath]) {
      const matchTenantStr = firstStage.$match[tenantIdPath].toString();
      if (matchTenantStr !== currentTenantId) {
        return next(
          new TenantIsolationViolationError(
            `Cross-tenant aggregation attempted: ${matchTenantStr} != ${currentTenantId}`
          )
        );
      }
    } else {
      pipeline.unshift({
        $match: {
          [tenantIdPath]: new mongoose.Types.ObjectId(currentTenantId)
        }
      } as any);
    }

    next();
  });
}

