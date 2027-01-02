import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { config } from './config/env';
import { prisma } from './config/prisma';
import { ensureBucketExists } from './config/supabase';
import { errorHandler } from './utils/errors';
import { bigintSerializationMiddleware } from './middleware/bigintSerialization';
import { enforceMaintenanceMode, getMaintenanceState } from './services/maintenance';
import authRoutes from './routes/auth';
import groupsRoutes from './routes/groups';
import expensesRoutes from './routes/expenses';
import settlementsRoutes from './routes/settlements';
import usersRoutes from './routes/users';
import notificationsRoutes from './routes/notifications';
import adminRoutes from './routes/admin';
import adminSubscriptionsRoutes from './routes/adminSubscriptions';
import feedbackRoutes from './routes/feedback';
import financialRoutes from './routes/financial';
import personalExpensesRoutes from './routes/personalExpenses';
import subscriptionsRoutes from './routes/subscriptions';
import receiptsRoutes from './routes/receipts';
import tripsRoutes from './routes/trips';

const app = express();

app.set('trust proxy', 1);

// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// CORS
app.use(cors({
  origin: config.frontendUrl,
  credentials: true,
}));

// Rate limiting — skip /health so uptime checks are never throttled.
const limiter = rateLimit({
  windowMs: config.rateLimitWindowMs,
  max: config.rateLimitMaxRequests,
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health',
});
app.use(limiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

// BigInt → Number JSON serialization guard
app.use(bigintSerializationMiddleware);

// Health check
app.get('/health', async (_req, res) => {
  const maintenance = await getMaintenanceState();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    maintenanceMode: maintenance.maintenanceMode,
    maintenanceMessage: maintenance.message,
  });
});

// API routes
app.use('/auth', authRoutes);
app.use('/groups', enforceMaintenanceMode, groupsRoutes);
app.use('/expenses', enforceMaintenanceMode, expensesRoutes);
app.use('/settlements', enforceMaintenanceMode, settlementsRoutes);
app.use('/users', enforceMaintenanceMode, usersRoutes);
app.use('/notifications', enforceMaintenanceMode, notificationsRoutes);
app.use('/financial', enforceMaintenanceMode, financialRoutes);
app.use('/personal-expenses', enforceMaintenanceMode, personalExpensesRoutes);
app.use('/subscriptions', enforceMaintenanceMode, subscriptionsRoutes);
app.use('/receipts', enforceMaintenanceMode, receiptsRoutes);
app.use('/trips', enforceMaintenanceMode, tripsRoutes);
app.use('/admin/subscriptions', adminSubscriptionsRoutes);
app.use('/admin', adminRoutes);
app.use('/feedback', enforceMaintenanceMode, feedbackRoutes);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use(errorHandler);

// Start server
async function start() {
  try {
    // Test database connection
    await prisma.$connect();
    console.log('✓ Database connected');

    // Ensure storage bucket exists (non-fatal if Supabase Storage is temporarily unreachable)
    try {
      await ensureBucketExists();
      console.log('✓ Storage bucket ready');
    } catch (storageErr) {
      console.warn('⚠ Storage bucket check failed (continuing startup):', storageErr);
    }

    app.listen(config.port, () => {
      console.log(`🚀 Server running on http://localhost:${config.port}`);
      console.log(`📝 Environment: ${config.nodeEnv}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Graceful shutdown
process.on('SIGINT', async () => {
  console.log('\nShutting down...');
  await prisma.$disconnect();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('\nShutting down...');
  await prisma.$disconnect();
  process.exit(0);
});

// Log unhandled promise rejections and uncaught exceptions without swallowing
// them (they are still fatal, but we capture context before exiting).
process.on('unhandledRejection', (reason: unknown) => {
  console.error('Unhandled rejection:', reason);
});

process.on('uncaughtException', (error: Error) => {
  console.error('Uncaught exception:', error);
  process.exit(1);
});

start();