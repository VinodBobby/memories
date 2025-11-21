import dotenv from 'dotenv';
import path from 'path';
import { existsSync } from 'fs';

// Load environment variables
// Handle both running from root (pnpm --filter) and from package directory
const currentDir = process.cwd();
const isRunningFromRoot = !currentDir.includes('packages/image-service');

let packageDir: string;
let rootDir: string;

if (isRunningFromRoot) {
  // Running from project root
  rootDir = currentDir;
  packageDir = path.join(rootDir, 'packages/image-service');
} else {
  // Running from package directory
  packageDir = currentDir;
  rootDir = path.resolve(packageDir, '../..');
}

// Load in priority order: package .env.local > root .env.local > package .env > root .env
const envFiles = [
  path.join(packageDir, '.env.local'),
  path.join(rootDir, '.env.local'),
  path.join(packageDir, '.env'),
  path.join(rootDir, '.env'),
];

let loaded = false;
for (const envFile of envFiles) {
  if (existsSync(envFile)) {
    const result = dotenv.config({ path: envFile, override: false });
    if (result.parsed && Object.keys(result.parsed).length > 0) {
      if (!loaded) {
        console.log(`[Image Service] Loaded environment from: ${envFile}`);
        loaded = true;
      }
    }
  }
}

// Verify required variables are loaded (but don't throw - let db-client handle that)
if (!process.env.DATABASE_URL || !process.env.DATABASE_SERVICE_ROLE_KEY) {
  console.warn(
    `[Image Service] WARNING: DATABASE_URL or DATABASE_SERVICE_ROLE_KEY not found.\n` +
    `  Checked files: ${envFiles.map(f => existsSync(f) ? `✓ ${f}` : `✗ ${f}`).join('\n    ')}\n` +
    `  Current directory: ${currentDir}\n` +
    `  Make sure your .env.local has real values (not placeholders)`
  );
}
