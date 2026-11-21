import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type GoodsReceiptQCStatus = 'pending' | 'passed' | 'failed' | 'partially_passed';

export interface IGoodsReceiptItem {
  productVariantId: Types.ObjectId;
  locationId?: Types.ObjectId | null;
  batchNumber?: string;
  expiryDate?: Date;
  serialNumbers?: string[];
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  rejectionReason?: string;
  unitCost: number;
}

export interface IGoodsReceipt extends Document {
  tenantId: Types.ObjectId;
  receiptNumber: string;
  purchaseOrderId: Types.ObjectId;
  supplierId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  receivedDate: Date;
  deliveryNoteNumber?: string;
  items: IGoodsReceiptItem[];
  receivedBy: Types.ObjectId;
  stockMovementIds: Types.ObjectId[];
  qcStatus: GoodsReceiptQCStatus;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const goodsReceiptItemSchema = new Schema<IGoodsReceiptItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    locationId: {
      type: Schema.Types.ObjectId,
      ref: 'WarehouseLocation',
      default: null
    },
    batchNumber: {
      type: String,
      trim: true,
      uppercase: true
    },
    expiryDate: {
      type: Date
    },
    serialNumbers: {
      type: [String],
      default: []
    },
    receivedQty: {
      type: Number,
      required: true,
      min: 0.0001
    },
    acceptedQty: {
      type: Number,
      required: true,
      min: 0
    },
    rejectedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    rejectionReason: {
      type: String,
      trim: true
    },
    unitCost: {
      type: Number,
      required: true,
      min: 0
    }
  },
  { _id: false }
);

const goodsReceiptSchema = new Schema<IGoodsReceipt>(
  {
    receiptNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    purchaseOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: true,
      index: true
    },
    supplierId: {
      type: Schema.Types.ObjectId,
      ref: 'Supplier',
      required: true,
      index: true
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
      index: true
    },
    receivedDate: {
      type: Date,
      default: Date.now
    },
    deliveryNoteNumber: {
      type: String,
      trim: true
    },
    items: {
      type: [goodsReceiptItemSchema],
      required: true,
      validate: [(v: any[]) => v.length > 0, 'Goods receipt must contain at least one item']
    },
    receivedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    stockMovementIds: {
      type: [Schema.Types.ObjectId],
      ref: 'StockMovement',
      default: []
    },
    qcStatus: {
      type: String,
      enum: ['pending', 'passed', 'failed', 'partially_passed'],
      default: 'passed',
      index: true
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

goodsReceiptSchema.plugin(multiTenancyPlugin);

// Compound indexes
goodsReceiptSchema.index({ tenantId: 1, receiptNumber: 1 }, { unique: true });
goodsReceiptSchema.index({ tenantId: 1, purchaseOrderId: 1 });
goodsReceiptSchema.index({ tenantId: 1, supplierId: 1, receivedDate: -1 });

export const GoodsReceiptModel = model<IGoodsReceipt>('GoodsReceipt', goodsReceiptSchema);

