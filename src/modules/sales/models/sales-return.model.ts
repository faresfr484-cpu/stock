import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type ReturnCondition = 'good' | 'damaged' | 'scrap';
export type SalesReturnStatus = 'pending' | 'approved' | 'completed' | 'rejected';

export interface ISalesReturnItem {
  productVariantId: Types.ObjectId;
  returnedQty: number;
  restock: boolean;
  condition: ReturnCondition;
  reason: string;
  unitRefundAmount: number;
  subtotal: number;
}

export interface ISalesReturn extends Document {
  tenantId: Types.ObjectId;
  returnNumber: string;
  salesOrderId: Types.ObjectId;
  salesInvoiceId?: Types.ObjectId | null;
  customerId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  creditNoteNumber?: string;
  creditAmount: number;
  status: SalesReturnStatus;
  items: ISalesReturnItem[];
  stockMovementIds: Types.ObjectId[];
  notes?: string;
  processedBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const salesReturnItemSchema = new Schema<ISalesReturnItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    returnedQty: {
      type: Number,
      required: true,
      min: 1
    },
    restock: {
      type: Boolean,
      default: true
    },
    condition: {
      type: String,
      enum: ['good', 'damaged', 'scrap'],
      default: 'good'
    },
    reason: {
      type: String,
      required: true
    },
    unitRefundAmount: {
      type: Number,
      required: true,
      min: 0
    },
    subtotal: {
      type: Number,
      required: true
    }
  },
  { _id: false }
);

const salesReturnSchema = new Schema<ISalesReturn>(
  {
    returnNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
    },
    salesOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'SalesOrder',
      required: true,
      index: true
    },
    salesInvoiceId: {
      type: Schema.Types.ObjectId,
      ref: 'SalesInvoice',
      default: null
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true
    },
    creditNoteNumber: {
      type: String,
      trim: true,
      uppercase: true
    },
    creditAmount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'completed', 'rejected'],
      default: 'pending',
      index: true
    },
    items: {
      type: [salesReturnItemSchema],
      required: true
    },
    stockMovementIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'StockMovement'
      }
    ],
    notes: {
      type: String
    },
    processedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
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

salesReturnSchema.plugin(multiTenancyPlugin);

salesReturnSchema.index({ tenantId: 1, returnNumber: 1 }, { unique: true });
salesReturnSchema.index(
  { tenantId: 1, creditNoteNumber: 1 },
  { unique: true, partialFilterExpression: { creditNoteNumber: { $type: 'string' } } }
);

export const SalesReturnModel = model<ISalesReturn>('SalesReturn', salesReturnSchema);

