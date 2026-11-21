import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type PurchaseOrderStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'issued'
  | 'partially_received'
  | 'received'
  | 'billed'
  | 'closed'
  | 'cancelled';

export interface IPurchaseOrderItem {
  productVariantId: Types.ObjectId;
  orderedQty: number;
  receivedQty: number;
  billedQty: number;
  unitPrice: number;
  taxRate: number;      // percentage, e.g. 15 for 15%
  subtotal: number;     // orderedQty * unitPrice
  taxAmount: number;    // subtotal * (taxRate / 100)
  total: number;        // subtotal + taxAmount
}

export interface IPurchaseOrder extends Document {
  tenantId: Types.ObjectId;
  orderNumber: string;
  supplierId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  status: PurchaseOrderStatus;
  items: IPurchaseOrderItem[];
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  currency: string;
  paymentTerms: string;
  orderDate: Date;
  expectedDeliveryDate: Date;
  actualDeliveryDate?: Date | null;
  purchaseRequestId?: Types.ObjectId | null;
  approvedBy?: Types.ObjectId | null;
  approvedAt?: Date | null;
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const purchaseOrderItemSchema = new Schema<IPurchaseOrderItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    orderedQty: {
      type: Number,
      required: true,
      min: 0.0001
    },
    receivedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    billedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    taxRate: {
      type: Number,
      default: 0,
      min: 0
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0
    },
    taxAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    total: {
      type: Number,
      required: true,
      min: 0
    }
  },
  { _id: false }
);

const purchaseOrderSchema = new Schema<IPurchaseOrder>(
  {
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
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
    status: {
      type: String,
      enum: [
        'draft',
        'pending_approval',
        'approved',
        'issued',
        'partially_received',
        'received',
        'billed',
        'closed',
        'cancelled'
      ],
      default: 'draft',
      index: true
    },
    items: {
      type: [purchaseOrderItemSchema],
      required: true,
      validate: [(v: any[]) => v.length > 0, 'Purchase order must contain at least one item']
    },
    subtotal: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    taxTotal: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    grandTotal: {
      type: Number,
      required: true,
      default: 0,
      min: 0
    },
    currency: {
      type: String,
      default: 'USD',
      trim: true,
      uppercase: true
    },
    paymentTerms: {
      type: String,
      default: 'Net 30',
      trim: true
    },
    orderDate: {
      type: Date,
      default: Date.now
    },
    expectedDeliveryDate: {
      type: Date,
      required: true
    },
    actualDeliveryDate: {
      type: Date,
      default: null
    },
    purchaseRequestId: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseRequest',
      default: null
    },
    approvedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    approvedAt: {
      type: Date,
      default: null
    },
    notes: {
      type: String,
      trim: true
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

purchaseOrderSchema.plugin(multiTenancyPlugin);

// Compound indexes
purchaseOrderSchema.index({ tenantId: 1, orderNumber: 1 }, { unique: true });
purchaseOrderSchema.index({ tenantId: 1, status: 1 });
purchaseOrderSchema.index({ tenantId: 1, supplierId: 1, createdAt: -1 });

export const PurchaseOrderModel = model<IPurchaseOrder>('PurchaseOrder', purchaseOrderSchema);

