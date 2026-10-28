import { Schema, model, Document, Types } from 'mongoose';
import { UserRole } from '../../../core/rbac/roles';
import { Permission, ROLE_PERMISSIONS } from '../../../core/rbac/permissions';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IUser extends Document {
  tenantId: Types.ObjectId;
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  phone?: string;
  role: UserRole;
  departmentId?: Types.ObjectId;
  assignedWarehouseIds: Types.ObjectId[];
  permissions: Permission[];
  isActive: boolean;
  failedLoginAttempts: number;
  lockoutUntil?: Date | null;
  lastLoginAt?: Date | null;
  isDeleted: boolean;
  createdBy?: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
  isLocked(): boolean;
}

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    passwordHash: {
      type: String,
      required: true
    },
    firstName: {
      type: String,
      required: true,
      trim: true
    },
    lastName: {
      type: String,
      required: true,
      trim: true
    },
    phone: {
      type: String,
      trim: true
    },
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.VIEWER,
      required: true
    },
    departmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Department',
      default: null
    },
    assignedWarehouseIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Warehouse'
      }
    ],
    permissions: {
      type: [String],
      default: []
    },
    isActive: {
      type: Boolean,
      default: true
    },
    failedLoginAttempts: {
      type: Number,
      default: 0
    },
    lockoutUntil: {
      type: Date,
      default: null
    },
    lastLoginAt: {
      type: Date,
      default: null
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

// Auto-assign default permissions if permissions array is empty upon creation
userSchema.pre('save', function (next) {
  if (this.isNew && (!this.permissions || this.permissions.length === 0)) {
    this.permissions = ROLE_PERMISSIONS[this.role] || [];
  }
  next();
});

userSchema.methods.isLocked = function (): boolean {
  if (!this.lockoutUntil) return false;
  return new Date() < this.lockoutUntil;
};

userSchema.plugin(multiTenancyPlugin);

// Compound indexes
userSchema.index({ tenantId: 1, email: 1 });
userSchema.index({ tenantId: 1, role: 1 });
userSchema.index({ tenantId: 1, departmentId: 1 });
userSchema.index({ tenantId: 1, isDeleted: 1 });
userSchema.index({ tenantId: 1, firstName: 'text', lastName: 'text', email: 'text' });

export const UserModel = model<IUser>('User', userSchema);

