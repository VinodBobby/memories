const path = require('path');

// Resolve monorepo root - works in both local and Vercel
// When rootDirectory is set to packages/app, __dirname is packages/app
// So we go up two levels to get to monorepo root
const monorepoRoot = path.resolve(__dirname, '../..');

if (process.env.NODE_ENV === 'production' && !process.env.NEXT_PUBLIC_CDN_URL) {
  console.warn(
    '\x1b[33m[next.config] WARNING: NEXT_PUBLIC_CDN_URL is not set. ' +
    'All image requests will hit the image service pod directly, bypassing CDN caching. ' +
    'Set NEXT_PUBLIC_CDN_URL to your Cloudflare-fronted hostname for production.\x1b[0m'
  );
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Transpile workspace packages - this tells Next.js to compile the package
  transpilePackages: ['@memories/shared'],
  // Turbopack configuration
  turbopack: {
    // Set the root directory to the monorepo root for proper workspace resolution
    root: monorepoRoot,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: 'localhost',
      },
    ],
    // Next.js 16 defaults - optimized for performance
    minimumCacheTTL: 14400, // 4 hours
    imageSizes: [32, 48, 64, 96, 128, 256, 384], // 16 removed in Next.js 16
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    qualities: [75],
    maximumRedirects: 3,
    dangerouslyAllowLocalIP: false,
    formats: ['image/webp', 'image/avif'],
  },
  env: {
    NEXT_PUBLIC_DATABASE_URL: process.env.NEXT_PUBLIC_DATABASE_URL,
    NEXT_PUBLIC_DATABASE_ANON_KEY: process.env.NEXT_PUBLIC_DATABASE_ANON_KEY,
    NEXT_PUBLIC_IMAGE_SERVICE_URL: process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081',
    NEXT_PUBLIC_CDN_URL: process.env.NEXT_PUBLIC_CDN_URL,
  },
  // Optimize bundle size
  experimental: {
    optimizePackageImports: ['@supabase/supabase-js', '@supabase/ssr'],
  },
  // Compress output
  compress: true,
};

module.exports = nextConfig;

