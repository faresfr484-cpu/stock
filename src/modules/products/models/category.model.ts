import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface ICategory extends Document {
  tenantId: Types.ObjectId;
  name: string;
  slug: string;
  description?: string;
  parentId?: Types.ObjectId | null;
  path: string; // e.g. "/raw-materials/metals"
  level: number;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const categorySchema = new Schema<ICategory>(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    description: {
      type: String,
      trim: true
    },
    parentId: {
      type: Schema.Types.ObjectId,
      ref: 'Category',
      default: null
    },
    path: {
      type: String,
      required: true,
      default: '/'
    },
    level: {
      type: Number,
      required: true,
      default: 0
    },
    isDeleted: {
      type: Boolean,
      default: false,
      index: true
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

categorySchema.plugin(multiTenancyPlugin);

// Compound indexes
categorySchema.index({ tenantId: 1, slug: 1 }, { unique: true });
categorySchema.index({ tenantId: 1, parentId: 1 });
categorySchema.index({ tenantId: 1, path: 1 });
categorySchema.index({ tenantId: 1, isDeleted: 1 });
categorySchema.index({ tenantId: 1, name: 'text' });

export const CategoryModel = model<ICategory>('Category', categorySchema);

