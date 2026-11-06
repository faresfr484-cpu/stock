import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IStockBalance extends Document {
  tenantId: Types.ObjectId;
  productVariantId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  locationId?: Types.ObjectId | null;
  batchId?: Types.ObjectId | null;
  onHandQuantity: number;
  reservedQuantity: number;
  availableQuantity: number; // onHandQuantity - reservedQuantity
  unitCost: number; // Moving Weighted Average or current standard cost
  version: number; // Optimistic locking
  createdAt: Date;
  updatedAt: Date;
}

const stockBalanceSchema = new Schema<IStockBalance>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true,
      index: true
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
      index: true
    },
    locationId: {
      type: Schema.Types.ObjectId,
      ref: 'WarehouseLocation',
      default: null
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      default: null
    },
    onHandQuantity: {
      type: Number,
      required: true,
      default: 0
    },
    reservedQuantity: {
      type: Number,
      required: true,
      default: 0
    },
    availableQuantity: {
      type: Number,
      required: true,
      default: 0
    },
    unitCost: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    version: {
      type: Number,
      required: true,
      default: 0
    }
  },
  {
    timestamps: true
  }
);

stockBalanceSchema.plugin(multiTenancyPlugin);

// Compound unique index ensuring one balance record per dimension combination
stockBalanceSchema.index(
  {
    tenantId: 1,
    productVariantId: 1,
    warehouseId: 1,
    locationId: 1,
    batchId: 1
  },
  { unique: true }
);

stockBalanceSchema.index({ tenantId: 1, warehouseId: 1, availableQuantity: 1 });
stockBalanceSchema.index({ tenantId: 1, productVariantId: 1 });

export const StockBalanceModel = model<IStockBalance>('StockBalance', stockBalanceSchema);

