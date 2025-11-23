import { NextRequest } from 'next/server';

/**
 * Extract client IP address from request headers
 * Handles Cloudflare and Vercel-specific headers with proper priority
 * 
 * Priority order (most accurate first):
 * 1. cf-connecting-ip (Cloudflare - original client IP, most accurate when Cloudflare is in front)
 * 2. x-vercel-forwarded-for (Vercel - accurate when no Cloudflare)
 * 3. x-forwarded-for (first IP in chain, original client)
 * 4. x-real-ip (fallback)
 * 
 * @param request - Next.js request object
 * @returns Client IP address or undefined if not found
 */
export function getClientIp(request: NextRequest): string | undefined {
  // Cloudflare header (most accurate when Cloudflare CDN is in front)
  // This contains the original client IP, even when behind Cloudflare + Vercel
  const cloudflareIp = request.headers.get('cf-connecting-ip');
  if (cloudflareIp) {
    return cloudflareIp.trim();
  }

  // Vercel-specific header (accurate when Vercel is direct, or as fallback)
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    // x-vercel-forwarded-for can contain multiple IPs, take the first one
    return vercelIp.split(',')[0].trim();
  }

  // Standard forwarded header (may contain proxy chain)
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    // x-forwarded-for format: "client, proxy1, proxy2"
    // The first IP is the original client IP
    const ips = forwardedFor.split(',').map(ip => ip.trim());
    if (ips.length > 0 && ips[0]) {
      return ips[0];
    }
  }

  // Fallback header
  const realIp = request.headers.get('x-real-ip');
  if (realIp) {
    return realIp.trim();
  }

  // Last resort: try to get from request IP (may not be available)
  // Note: request.ip is not available in Next.js Edge Runtime
  return undefined;
}

