import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type QuotationStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired' | 'converted_to_so';

export interface IQuotationItem {
  productVariantId: Types.ObjectId;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  notes?: string;
}

export interface IQuotation extends Document {
  tenantId: Types.ObjectId;
  quotationNumber: string;
  customerId: Types.ObjectId;
  status: QuotationStatus;
  items: IQuotationItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  grandTotal: number;
  currency: string;
  exchangeRate: number;
  issueDate: Date;
  validUntil: Date;
  notes?: string;
  convertedSalesOrderId?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const quotationItemSchema = new Schema<IQuotationItem>(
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
    },
    notes: {
      type: String
    }
  },
  { _id: false }
);

const quotationSchema = new Schema<IQuotation>(
  {
    quotationNumber: {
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
    status: {
      type: String,
      enum: ['draft', 'sent', 'accepted', 'rejected', 'expired', 'converted_to_so'],
      default: 'draft',
      index: true
    },
    items: {
      type: [quotationItemSchema],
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
    issueDate: {
      type: Date,
      default: Date.now
    },
    validUntil: {
      type: Date,
      required: true
    },
    notes: {
      type: String
    },
    convertedSalesOrderId: {
      type: Schema.Types.ObjectId,
      ref: 'SalesOrder',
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

quotationSchema.plugin(multiTenancyPlugin);

quotationSchema.index({ tenantId: 1, quotationNumber: 1 }, { unique: true });
quotationSchema.index({ tenantId: 1, customerId: 1, status: 1 });

export const QuotationModel = model<IQuotation>('Quotation', quotationSchema);

