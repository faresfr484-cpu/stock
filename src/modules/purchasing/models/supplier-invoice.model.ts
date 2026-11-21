import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type InvoicePaymentStatus = 'unpaid' | 'partially_paid' | 'paid';
export type ThreeWayMatchStatus = 'pending' | 'matched' | 'quantity_variance' | 'price_variance' | 'unmatched';

export interface ISupplierInvoiceItem {
  productVariantId: Types.ObjectId;
  billedQty: number;
  unitPrice: number;
  taxRate: number;
  subtotal: number;
  taxAmount: number;
  total: number;
}

export interface IThreeWayMatchDetail {
  productVariantId: Types.ObjectId;
  poQty: number;
  poPrice: number;
  grnQty: number;
  invQty: number;
  invPrice: number;
  qtyVariance: number;   // invQty - grnQty
  priceVariance: number; // invPrice - poPrice
  status: 'matched' | 'quantity_variance' | 'price_variance';
}

export interface ISupplierInvoice extends Document {
  tenantId: Types.ObjectId;
  invoiceNumber: string;        // Supplier's external invoice number
  systemInvoiceNumber: string;  // Internal sequence number
  supplierId: Types.ObjectId;
  purchaseOrderId: Types.ObjectId;
  goodsReceiptId?: Types.ObjectId | null;
  invoiceDate: Date;
  dueDate: Date;
  items: ISupplierInvoiceItem[];
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  currency: string;
  paymentStatus: InvoicePaymentStatus;
  matchStatus: ThreeWayMatchStatus;
  matchDetails: IThreeWayMatchDetail[];
  notes?: string;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const invoiceItemSchema = new Schema<ISupplierInvoiceItem>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    billedQty: {
      type: Number,
      required: true,
      min: 0.0001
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

const matchDetailSchema = new Schema<IThreeWayMatchDetail>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true
    },
    poQty: { type: Number, required: true },
    poPrice: { type: Number, required: true },
    grnQty: { type: Number, required: true },
    invQty: { type: Number, required: true },
    invPrice: { type: Number, required: true },
    qtyVariance: { type: Number, required: true },
    priceVariance: { type: Number, required: true },
    status: {
      type: String,
      enum: ['matched', 'quantity_variance', 'price_variance'],
      required: true
    }
  },
  { _id: false }
);

const supplierInvoiceSchema = new Schema<ISupplierInvoice>(
  {
    invoiceNumber: {
      type: String,
      required: true,
      trim: true
    },
    systemInvoiceNumber: {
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
    purchaseOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'PurchaseOrder',
      required: true,
      index: true
    },
    goodsReceiptId: {
      type: Schema.Types.ObjectId,
      ref: 'GoodsReceipt',
      default: null
    },
    invoiceDate: {
      type: Date,
      required: true
    },
    dueDate: {
      type: Date,
      required: true
    },
    items: {
      type: [invoiceItemSchema],
      required: true,
      validate: [(v: any[]) => v.length > 0, 'Invoice must contain at least one item']
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0
    },
    taxTotal: {
      type: Number,
      required: true,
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
      trim: true,
      uppercase: true
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'partially_paid', 'paid'],
      default: 'unpaid',
      index: true
    },
    matchStatus: {
      type: String,
      enum: ['pending', 'matched', 'quantity_variance', 'price_variance', 'unmatched'],
      default: 'pending',
      index: true
    },
    matchDetails: {
      type: [matchDetailSchema],
      default: []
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

supplierInvoiceSchema.plugin(multiTenancyPlugin);

// Compound indexes
supplierInvoiceSchema.index({ tenantId: 1, systemInvoiceNumber: 1 }, { unique: true });
supplierInvoiceSchema.index({ tenantId: 1, supplierId: 1, invoiceNumber: 1 }, { unique: true });
supplierInvoiceSchema.index({ tenantId: 1, purchaseOrderId: 1 });
supplierInvoiceSchema.index({ tenantId: 1, matchStatus: 1 });

export const SupplierInvoiceModel = model<ISupplierInvoice>('SupplierInvoice', supplierInvoiceSchema);

