// Database-per-service: every service connects to the same Atlas cluster
// but uses its OWN database (config.dbName). No service reads another's DB.
import mongoose from 'mongoose';
import { config } from '../config.js';
import { logger } from './logger.js';

export async function connectDb() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, { dbName: config.dbName, serverSelectionTimeoutMS: 15000 });
  logger.info({ db: config.dbName }, 'MongoDB connected');
}

export const dbStatus = () => (mongoose.connection.readyState === 1 ? 'up' : 'down');
