import mongoose, { ClientSession } from 'mongoose';
import { logger } from '../logger/logger';

export async function withTransaction<T>(
  work: (session: ClientSession) => Promise<T>,
  existingSession?: ClientSession
): Promise<T> {
  if (existingSession) {
    return work(existingSession);
  }

  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result!;
  } catch (error) {
    logger.error({ error }, 'Database transaction aborted due to error');
    throw error;
  } finally {
    await session.endSession();
  }
}

