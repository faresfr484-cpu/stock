import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export type ShipmentStatus = 'in_transit' | 'delivered' | 'cancelled';

export interface IShipmentItem {
  productVariantId: Types.ObjectId;
  quantity: number;
  locationId?: Types.ObjectId | null;
  batchId?: Types.ObjectId | null;
  serialNumbers?: string[];
}

export interface IShipment extends Document {
  tenantId: Types.ObjectId;
  shipmentNumber: string;
  salesOrderId: Types.ObjectId;
  customerId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  carrier?: string;
  trackingNumber?: string;
  shipmentDate: Date;
  status: ShipmentStatus;
  items: IShipmentItem[];
  stockMovementIds: Types.ObjectId[];
  notes?: string;
  dispatchedBy?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const shipmentItemSchema = new Schema<IShipmentItem>(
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
    locationId: {
      type: Schema.Types.ObjectId,
      ref: 'Location',
      default: null
    },
    batchId: {
      type: Schema.Types.ObjectId,
      ref: 'Batch',
      default: null
    },
    serialNumbers: {
      type: [String],
      default: []
    }
  },
  { _id: false }
);

const shipmentSchema = new Schema<IShipment>(
  {
    shipmentNumber: {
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
    carrier: {
      type: String,
      trim: true
    },
    trackingNumber: {
      type: String,
      trim: true
    },
    shipmentDate: {
      type: Date,
      default: Date.now
    },
    status: {
      type: String,
      enum: ['in_transit', 'delivered', 'cancelled'],
      default: 'in_transit',
      index: true
    },
    items: {
      type: [shipmentItemSchema],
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
    dispatchedBy: {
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

shipmentSchema.plugin(multiTenancyPlugin);

shipmentSchema.index({ tenantId: 1, shipmentNumber: 1 }, { unique: true });
shipmentSchema.index({ tenantId: 1, salesOrderId: 1 });

export const ShipmentModel = model<IShipment>('Shipment', shipmentSchema);

