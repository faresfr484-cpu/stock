import { ClientSession, Types } from 'mongoose';
import { UserSessionModel, IUserSession } from '../models/user-session.model';

export class UserSessionRepository {
  async create(data: Partial<IUserSession>, session?: ClientSession): Promise<IUserSession> {
    const docs = await UserSessionModel.create([data], { session, ordered: true });
    return docs[0];
  }

  async findActiveByJti(jti: string): Promise<IUserSession | null> {
    return UserSessionModel.findOne({
      refreshTokenJti: jti,
      revokedAt: null,
      expiresAt: { $gt: new Date() }
    });
  }

  async revoke(jti: string): Promise<IUserSession | null> {
    return UserSessionModel.findOneAndUpdate(
      { refreshTokenJti: jti, revokedAt: null },
      { $set: { revokedAt: new Date() } },
      { new: true }
    );
  }

  async revokeAllByUserId(userId: string): Promise<void> {
    await UserSessionModel.updateMany(
      { userId: new Types.ObjectId(userId), revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  }

  async listActiveByUserId(userId: string): Promise<IUserSession[]> {
    return UserSessionModel.find({
      userId: new Types.ObjectId(userId),
      revokedAt: null,
      expiresAt: { $gt: new Date() }
    }).sort({ createdAt: -1 });
  }
}

