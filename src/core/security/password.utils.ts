import bcrypt from 'bcrypt';
import { env } from '../../config/env.config';

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, env.PASSWORD_SALT_ROUNDS);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

