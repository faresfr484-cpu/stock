import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type TransferStatus = 'draft' | 'in_transit' | 'partially_received' | 'received' | 'cancelled';

export interface ITransferItem {
  productVariantId: Types.ObjectId;
  requestedQty: number;
  shippedQty: number;
  receivedQty: number;
  sourceLocationId?: Types.ObjectId;
  targetLocationId?: Types.ObjectId;
  batchId?: Types.ObjectId;
  serialNumbers?: string[];
}

export interface IStockTransfer extends Document {
  tenantId: Types.ObjectId;
  transferNumber: string;
  sourceWarehouseId: Types.ObjectId;
  targetWarehouseId: Types.ObjectId;
  status: TransferStatus;
  items: ITransferItem[];
  notes?: string;
  dispatchedAt?: Date | null;
  receivedAt?: Date | null;
  dispatchedBy?: Types.ObjectId | null;
  receivedBy?: Types.ObjectId | null;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const transferItemSchema = new Schema<ITransferItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    requestedQty: {
      type: Number,
      required: true,
      min: 0.0001
    },
    shippedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    receivedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    sourceLocationId: {
      type: Schema.Types.ObjectId,
      ref: 'WarehouseLocation'
    },
    targetLocationId: {
      type: Schema.Types.ObjectId,
      ref: 'WarehouseLocation'
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch'
    },
    serialNumbers: {
      type: [String],
      default: []
    }
  },
  { _id: false }
);

const stockTransferSchema = new Schema<IStockTransfer>(
  {
    transferNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    sourceWarehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true
    },
    targetWarehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true
    },
    status: {
      type: String,
      enum: ['draft', 'in_transit', 'partially_received', 'received', 'cancelled'],
      default: 'draft',
      index: true
    },
    items: {
      type: [transferItemSchema],
      required: true,
      validate: [(val: any[]) => val.length > 0, 'Transfer must contain at least one item']
    },
    notes: {
      type: String,
      trim: true
    },
    dispatchedAt: {
      type: Date,
      default: null
    },
    receivedAt: {
      type: Date,
      default: null
    },
    dispatchedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    }
  },
  {
    timestamps: true
  }
);

stockTransferSchema.plugin(multiTenancyPlugin);

// Compound indexes
stockTransferSchema.index({ tenantId: 1, transferNumber: 1 }, { unique: true });
stockTransferSchema.index({ tenantId: 1, status: 1 });
stockTransferSchema.index({ tenantId: 1, sourceWarehouseId: 1 });
stockTransferSchema.index({ tenantId: 1, targetWarehouseId: 1 });

export const StockTransferModel = model<IStockTransfer>('StockTransfer', stockTransferSchema);

