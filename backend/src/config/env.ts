import dotenv from 'dotenv';

dotenv.config();

export const config = {
  // Server
  port: parseInt(process.env.PORT || '3001', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendUrl: process.env.FRONTEND_URL
    || process.env.CORS_ORIGINS?.split(',')[0]?.trim()
    || 'http://localhost:5173',

  // Database
  databaseUrl: process.env.DATABASE_URL!,

  // Supabase
  supabaseUrl: process.env.SUPABASE_URL!,
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY!,
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY!,
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET || 'subtrack-files',

  // JWT
  jwtSecret: process.env.JWT_SECRET!,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  // Email
  resendApiKey: process.env.RESEND_API_KEY?.trim(),
  emailFrom: process.env.EMAIL_FROM?.trim() || 'onboarding@resend.dev',

  // File upload
  maxFileSize: parseInt(process.env.MAX_FILE_SIZE || '5242880', 10), // 5MB
  allowedMimeTypes: ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'],

  // Rate limiting
  rateLimitWindowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15 min
  rateLimitMaxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '750', 10),

  // Receipt OCR (processing is in memory; files are never persisted)
  ocrMaxFileSize: parseInt(process.env.OCR_MAX_FILE_SIZE || '5242880', 10), // 5MB
  ocrRateLimitWindowMs: parseInt(process.env.OCR_RATE_LIMIT_WINDOW_MS || '600000', 10), // 10 min
  ocrRateLimitMax: parseInt(process.env.OCR_RATE_LIMIT_MAX || '10', 10),
};

// Validate required env vars
const required = ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}