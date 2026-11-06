import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IUomConversion extends Document {
  tenantId: Types.ObjectId;
  fromUom: string;
  toUom: string;
  multiplier: number; // toQuantity = fromQuantity * multiplier
  productId?: Types.ObjectId | null;
  description?: string;
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const uomConversionSchema = new Schema<IUomConversion>(
  {
    fromUom: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    toUom: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    multiplier: {
      type: Number,
      required: true,
      min: 0.000001
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      default: null
    },
    description: {
      type: String,
      trim: true
    },
    isSystem: {
      type: Boolean,
      default: false
    }
  },
  {
    timestamps: true
  }
);

uomConversionSchema.plugin(multiTenancyPlugin);

// Compound unique index for conversion definition per tenant and optional product
uomConversionSchema.index(
  { tenantId: 1, fromUom: 1, toUom: 1, productId: 1 },
  { unique: true }
);

export const UomConversionModel = model<IUomConversion>('UomConversion', uomConversionSchema);

