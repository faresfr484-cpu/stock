import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type SalesOrderStatus =
  | 'draft'
  | 'confirmed'
  | 'partially_shipped'
  | 'shipped'
  | 'invoiced'
  | 'paid'
  | 'cancelled';

export interface ISalesOrderItem {
  productVariantId: Types.ObjectId;
  orderedQty: number;
  reservedQty: number;
  shippedQty: number;
  invoicedQty: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  notes?: string;
}

export interface ISalesOrder extends Document {
  tenantId: Types.ObjectId;
  orderNumber: string;
  customerId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  quotationId?: Types.ObjectId | null;
  status: SalesOrderStatus;
  items: ISalesOrderItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  currency: string;
  exchangeRate: number;
  paymentTerms: string;
  orderDate: Date;
  expectedShipmentDate: Date;
  isBackorderAllowed: boolean;
  notes?: string;
  confirmedBy?: Types.ObjectId;
  confirmedAt?: Date;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const salesOrderItemSchema = new Schema<ISalesOrderItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    orderedQty: {
      type: Number,
      required: true,
      min: 1
    },
    reservedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    shippedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    invoicedQty: {
      type: Number,
      default: 0,
      min: 0
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    discountPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    taxRate: {
      type: Number,
      default: 0,
      min: 0
    },
    subtotal: {
      type: Number,
      required: true
    },
    taxAmount: {
      type: Number,
      default: 0
    },
    total: {
      type: Number,
      required: true
    },
    notes: {
      type: String
    }
  },
  { _id: false }
);

const salesOrderSchema = new Schema<ISalesOrder>(
  {
    orderNumber: {
      type: String,
      required: true,
      trim: true,
      uppercase: true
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
      required: true,
      index: true
    },
    quotationId: {
      type: Schema.Types.ObjectId,
      ref: 'Quotation',
      default: null
    },
    status: {
      type: String,
      enum: ['draft', 'confirmed', 'partially_shipped', 'shipped', 'invoiced', 'paid', 'cancelled'],
      default: 'draft',
      index: true
    },
    items: {
      type: [salesOrderItemSchema],
      required: true
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0
    },
    discountTotal: {
      type: Number,
      default: 0,
      min: 0
    },
    taxTotal: {
      type: Number,
      default: 0,
      min: 0
    },
    grandTotal: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true
    },
    exchangeRate: {
      type: Number,
      default: 1.0,
      min: 0
    },
    paymentTerms: {
      type: String,
      default: 'Net 30'
    },
    orderDate: {
      type: Date,
      default: Date.now
    },
    expectedShipmentDate: {
      type: Date,
      required: true
    },
    isBackorderAllowed: {
      type: Boolean,
      default: false
    },
    notes: {
      type: String
    },
    confirmedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User'
    },
    confirmedAt: {
      type: Date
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

salesOrderSchema.plugin(multiTenancyPlugin);

salesOrderSchema.index({ tenantId: 1, orderNumber: 1 }, { unique: true });
salesOrderSchema.index({ tenantId: 1, customerId: 1, status: 1 });
salesOrderSchema.index({ tenantId: 1, warehouseId: 1 });

export const SalesOrderModel = model<ISalesOrder>('SalesOrder', salesOrderSchema);

