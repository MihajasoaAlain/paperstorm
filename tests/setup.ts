import mongoose from 'mongoose';
import { config } from '../src/config/index.js';

const TEST_DB_URI = config.mongodb.uri.replace(/\/[^/]+$/, '/document-service-test');

export async function setupTestDB() {
  await mongoose.connect(TEST_DB_URI);
}

export async function teardownTestDB() {
  if (mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase();
  }
  await mongoose.disconnect();
}

export async function clearCollections() {
  if (!mongoose.connection.db) return;
  const collections = await mongoose.connection.db.collections();
  for (const collection of collections) {
    await collection.deleteMany({});
  }
}
