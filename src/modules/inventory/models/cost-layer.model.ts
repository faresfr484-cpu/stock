import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface ICostLayer extends Document {
  tenantId: Types.ObjectId;
  productVariantId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  movementId: Types.ObjectId;
  initialQuantity: number;
  remainingQuantity: number;
  unitCost: number;
  receivedAt: Date;
  isExhausted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const costLayerSchema = new Schema<ICostLayer>(
  {
    productVariantId: {
      type: Schema.Types.ObjectId,
      ref: 'ProductVariant',
      required: true,
      index: true
    },
    warehouseId: {
      type: Schema.Types.ObjectId,
      ref: 'Warehouse',
      required: true,
      index: true
    },
    movementId: {
      type: Schema.Types.ObjectId,
      ref: 'StockMovement',
      required: true
    },
    initialQuantity: {
      type: Number,
      required: true,
      min: 0.0001
    },
    remainingQuantity: {
      type: Number,
      required: true,
      min: 0
    },
    unitCost: {
      type: Number,
      required: true,
      min: 0
    },
    receivedAt: {
      type: Date,
      required: true,
      index: true
    },
    isExhausted: {
      type: Boolean,
      default: false,
      index: true
    }
  },
  {
    timestamps: true
  }
);

costLayerSchema.plugin(multiTenancyPlugin);

// Compound index for FIFO layer queries
costLayerSchema.index({
  tenantId: 1,
  productVariantId: 1,
  warehouseId: 1,
  isExhausted: 1,
  receivedAt: 1
});

export const CostLayerModel = model<ICostLayer>('CostLayer', costLayerSchema);

