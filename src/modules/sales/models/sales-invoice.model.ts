import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type SalesInvoiceStatus = 'unpaid' | 'partially_paid' | 'paid' | 'cancelled';

export interface ISalesInvoiceItem {
  productVariantId: Types.ObjectId;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
  subtotal: number;
  taxAmount: number;
  total: number;
}

export interface ISalesInvoice extends Document {
  tenantId: Types.ObjectId;
  invoiceNumber: string;
  salesOrderId: Types.ObjectId;
  shipmentId?: Types.ObjectId | null;
  customerId: Types.ObjectId;
  invoiceDate: Date;
  dueDate: Date;
  items: ISalesInvoiceItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  currency: string;
  exchangeRate: number;
  paidAmount: number;
  status: SalesInvoiceStatus;
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const salesInvoiceItemSchema = new Schema<ISalesInvoiceItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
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
    }
  },
  { _id: false }
);

const salesInvoiceSchema = new Schema<ISalesInvoice>(
  {
    invoiceNumber: {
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
    shipmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Shipment',
      default: null
    },
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      required: true,
      index: true
    },
    invoiceDate: {
      type: Date,
      default: Date.now
    },
    dueDate: {
      type: Date,
      required: true
    },
    items: {
      type: [salesInvoiceItemSchema],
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
    paidAmount: {
      type: Number,
      default: 0,
      min: 0
    },
    status: {
      type: String,
      enum: ['unpaid', 'partially_paid', 'paid', 'cancelled'],
      default: 'unpaid',
      index: true
    },
    notes: {
      type: String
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

salesInvoiceSchema.plugin(multiTenancyPlugin);

salesInvoiceSchema.index({ tenantId: 1, invoiceNumber: 1 }, { unique: true });
salesInvoiceSchema.index({ tenantId: 1, customerId: 1, status: 1 });
salesInvoiceSchema.index({ tenantId: 1, salesOrderId: 1 });

export const SalesInvoiceModel = model<ISalesInvoice>('SalesInvoice', salesInvoiceSchema);

