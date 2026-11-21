import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface ICustomerPriceList extends Document {
  tenantId: Types.ObjectId;
  customerId?: Types.ObjectId | null;
  priceTier?: 'standard' | 'wholesale' | 'vip';
  productVariantId: Types.ObjectId;
  unitPrice: number;
  minOrderQty: number;
  discountPercent: number;
  currency: string;
  validFrom: Date;
  validTo?: Date;
  notes?: string;
  isActive: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const customerPriceListSchema = new Schema<ICustomerPriceList>(
  {
    customerId: {
      type: Schema.Types.ObjectId,
      ref: 'Customer',
      default: null,
      index: true
    },
    priceTier: {
      type: String,
      enum: ['standard', 'wholesale', 'vip'],
      default: null
    },
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true,
      index: true
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0
    },
    minOrderQty: {
      type: Number,
      default: 1,
      min: 1
    },
    discountPercent: {
      type: Number,
      default: 0,
      min: 0,
      max: 100
    },
    currency: {
      type: String,
      default: 'USD',
      uppercase: true
    },
    validFrom: {
      type: Date,
      default: Date.now
    },
    validTo: {
      type: Date
    },
    notes: {
      type: String
    },
    isActive: {
      type: Boolean,
      default: true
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

customerPriceListSchema.plugin(multiTenancyPlugin);

customerPriceListSchema.index(
  { tenantId: 1, customerId: 1, productVariantId: 1, minOrderQty: 1 },
  { unique: true, partialFilterExpression: { customerId: { $type: 'objectId' } } }
);

export const CustomerPriceListModel = model<ICustomerPriceList>('CustomerPriceList', customerPriceListSchema);

