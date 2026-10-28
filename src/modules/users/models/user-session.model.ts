import { Schema, model, Document, Types } from 'mongoose';
import { multiTenancyPlugin } from '../../../core/tenant/mongoose-multitenancy.plugin';

export interface IUserSession extends Document {
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  refreshTokenJti: string;
  refreshTokenHash: string;
  userAgent?: string;
  ipAddress?: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const userSessionSchema = new Schema<IUserSession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    refreshTokenJti: {
      type: String,
      required: true,
      unique: true,
      index: true
    },
    refreshTokenHash: {
      type: String,
      required: true
    },
    userAgent: {
      type: String
    },
    ipAddress: {
      type: String
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 } // TTL index automatically removes expired sessions
    },
    revokedAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

userSessionSchema.plugin(multiTenancyPlugin);
userSessionSchema.index({ tenantId: 1, userId: 1, revokedAt: 1 });

export const UserSessionModel = model<IUserSession>('UserSession', userSessionSchema);

