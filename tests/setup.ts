import path from 'path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';

let replSet: MongoMemoryReplSet;

// Store MongoDB binaries inside the workspace to avoid root user home EPERM
const cacheDir = path.resolve(__dirname, '../.cache/mongodb-binaries');
process.env.MONGOMS_DOWNLOAD_DIR = cacheDir;
process.env.MONGOMS_CACHE_DIR = cacheDir;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.LOG_LEVEL = 'fatal';
  process.env.JWT_ACCESS_SECRET = 'test_access_secret_key_12345678901234';
  process.env.JWT_REFRESH_SECRET = 'test_refresh_secret_key_12345678901234';

  replSet = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: 'wiredTiger'
    }
  });

  const uri = replSet.getUri();
  await mongoose.connect(uri);
});

afterAll(async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (replSet) {
    await replSet.stop();
  }
});
