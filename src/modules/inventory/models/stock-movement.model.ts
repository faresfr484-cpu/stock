import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';
import { BadRequestError } from '../../../core/errors/app-error';

export type StockMovementType =
  | 'RECEIPT'
  | 'ISSUE'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'ADJUSTMENT_INCREASE'
  | 'ADJUSTMENT_DECREASE'
  | 'RETURN_CUSTOMER'
  | 'RETURN_SUPPLIER'
  | 'PRODUCTION_CONSUME'
  | 'PRODUCTION_OUTPUT'
  | 'SCRAP';

export type MovementReferenceType = 'PO' | 'SO' | 'WO' | 'TRANSFER' | 'ADJUSTMENT' | 'QC' | 'SCAN' | 'MANUAL';

export interface IStockMovement extends Document {
  tenantId: Types.ObjectId;
  movementNumber: string; // e.g. "MOV-2026-000001"
  type: StockMovementType;
  referenceType: MovementReferenceType;
  referenceId?: string;
  productVariantId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  locationId?: Types.ObjectId | null;
  batchId?: Types.ObjectId | null;
  quantity: number; // Positive for inward, negative for outward
  unitCost: number;
  totalValue: number;
  balanceAfter: number;
  serialNumbers: string[];
  performedBy?: Types.ObjectId | null;
  idempotencyKey?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const stockMovementSchema = new Schema<IStockMovement>(
  {
    movementNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    type: {
      type: String,
      enum: [
        'RECEIPT',
        'ISSUE',
        'TRANSFER_OUT',
        'TRANSFER_IN',
        'ADJUSTMENT_INCREASE',
        'ADJUSTMENT_DECREASE',
        'RETURN_CUSTOMER',
        'RETURN_SUPPLIER',
        'PRODUCTION_CONSUME',
        'PRODUCTION_OUTPUT',
        'SCRAP'
      ],
      required: true,
      index: true
    },
    referenceType: {
      type: String,
      enum: ['PO', 'SO', 'WO', 'TRANSFER', 'ADJUSTMENT', 'QC', 'SCAN', 'MANUAL'],
      required: true
    },
    referenceId: {
      type: String,
      trim: true
    },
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
    quantity: {
      type: Number,
      required: true
    },
    unitCost: {
      type: Number,
      required: true,
      min: 0
    },
    totalValue: {
      type: Number,
      required: true
    },
    balanceAfter: {
      type: Number,
      required: true
    },
    serialNumbers: {
      type: [String],
      default: []
    },
    performedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    idempotencyKey: {
      type: String,
      trim: true
    },
    notes: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

// IMMUTABILITY ENFORCEMENT: Never update or delete ledger movements!
const preventMutation = () => {
  throw new BadRequestError('StockMovement is an immutable financial ledger. Reversals must be recorded as new movements.');
};

stockMovementSchema.pre('updateOne', preventMutation);
stockMovementSchema.pre('updateMany', preventMutation);
stockMovementSchema.pre('findOneAndUpdate', preventMutation);
stockMovementSchema.pre('deleteOne', preventMutation);
stockMovementSchema.pre('deleteMany', preventMutation);
stockMovementSchema.pre('findOneAndDelete', preventMutation);

stockMovementSchema.plugin(multiTenancyPlugin);

// Compound indexes
stockMovementSchema.index({ tenantId: 1, movementNumber: 1 }, { unique: true });
stockMovementSchema.index({ tenantId: 1, productVariantId: 1, createdAt: -1 });
stockMovementSchema.index({ tenantId: 1, warehouseId: 1, createdAt: -1 });
stockMovementSchema.index({ tenantId: 1, referenceType: 1, referenceId: 1 });
stockMovementSchema.index({ tenantId: 1, idempotencyKey: 1 }, { sparse: true });

export const StockMovementModel = model<IStockMovement>('StockMovement', stockMovementSchema);

