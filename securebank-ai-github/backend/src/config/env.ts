import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',

  dbDriver: (process.env.DB_DRIVER || 'auto') as 'auto' | 'mysql' | 'sqlite',
  dbHost: process.env.DB_HOST || '127.0.0.1',
  dbPort: Number(process.env.DB_PORT || 3306),
  dbUser: process.env.DB_USER || 'root',
  dbPassword: process.env.DB_PASSWORD || '',
  dbName: process.env.DB_NAME || 'securebank_ai',
  sqlitePath: process.env.SQLITE_PATH || './data/securebank_ai.db',

  jwtSecret: process.env.JWT_SECRET || 'securebank_ai_dev_jwt_secret_key_2026_change_in_prod',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '4h',
  csrfSecret: process.env.CSRF_SECRET || 'securebank_ai_dev_csrf_secret_key_2026',

  seedAdminUsername: process.env.SEED_ADMIN_USERNAME || 'soc_admin',
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL || 'soc-admin@securebank.local',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@Secure2026!',

  sqliBlockThreshold: Number(process.env.SQLI_BLOCK_THRESHOLD || 60),
  sqliCriticalThreshold: Number(process.env.SQLI_CRITICAL_THRESHOLD || 80),
  maxLoginAttempts: Number(process.env.MAX_LOGIN_ATTEMPTS || 5),
  loginLockMinutes: Number(process.env.LOGIN_LOCK_MINUTES || 15),
};
