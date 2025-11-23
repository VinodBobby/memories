# IP Address Extraction

This document explains how client IP addresses are extracted from request headers, with special handling for Vercel deployments.

## Overview

The application uses a dedicated IP extraction utility (`lib/utils/ip.ts`) that prioritizes Vercel-specific headers for accurate client IP detection.

## IP Extraction Priority

The `getClientIp()` function checks headers in this order (most accurate first):

1. **`cf-connecting-ip`** (Cloudflare-specific)
   - **Most accurate** when Cloudflare CDN is in front of Vercel
   - Contains the original client IP directly from Cloudflare
   - Cloudflare strips proxy chains and provides the true client IP
   - Used when Cloudflare is configured in front of Vercel

2. **`x-vercel-forwarded-for`** (Vercel-specific)
   - Accurate when Vercel is the direct entry point (no Cloudflare)
   - Contains the original client IP
   - May contain multiple IPs (comma-separated), first one is used
   - Used as fallback when Cloudflare header is not present

3. **`x-forwarded-for`** (Standard proxy header)
   - Standard header used by proxies and load balancers
   - Format: `"client-ip, proxy1-ip, proxy2-ip"`
   - First IP in the chain is the original client IP
   - Used when Cloudflare/Vercel headers are not available

4. **`x-real-ip`** (Fallback)
   - Alternative header sometimes used by proxies
   - Less reliable, used as last resort

## Implementation

```typescript
// From lib/utils/ip.ts
export function getClientIp(request: NextRequest): string | undefined {
  // 1. Try Cloudflare header first (most accurate when Cloudflare is in front)
  const cloudflareIp = request.headers.get('cf-connecting-ip');
  if (cloudflareIp) {
    return cloudflareIp.trim();
  }

  // 2. Try Vercel-specific header (accurate when no Cloudflare)
  const vercelIp = request.headers.get('x-vercel-forwarded-for');
  if (vercelIp) {
    return vercelIp.split(',')[0].trim();
  }

  // 3. Try standard forwarded header
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) {
    const ips = forwardedFor.split(',').map(ip => ip.trim());
    if (ips.length > 0) {
      return ips[0]; // First IP is original client
    }
  }

  // 4. Fallback
  return request.headers.get('x-real-ip')?.trim();
}
```

## Usage

The IP extraction is used in the visits API route:

```typescript
// From app/api/visits/route.ts
import { getClientIp } from '@/lib/utils/ip';

const clientIp = getClientIp(request);
```

## Why This Matters

### With Cloudflare + Vercel

When Cloudflare CDN is in front of Vercel:
```
Client → Cloudflare CDN → Vercel Edge → Vercel Function
```

- `cf-connecting-ip`: **Most accurate** - Cloudflare provides the original client IP
- `x-vercel-forwarded-for`: May contain Cloudflare's IP, not the original client
- `x-forwarded-for`: Contains the full chain (client, Cloudflare, Vercel)

### On Vercel Only

When Vercel is the direct entry point:
```
Client → Vercel Edge → Vercel Function
```

- `x-vercel-forwarded-for`: Contains the original client IP (most accurate)
- `x-forwarded-for`: May contain Vercel's internal IPs in the chain

### In Development

When running locally:
- `x-forwarded-for`: May not be present
- `x-real-ip`: May not be present
- IP may be `undefined` (which is acceptable)

### Behind Other Proxies

If deployed behind other proxies (Cloudflare, etc.):
- `x-forwarded-for`: Will contain the proxy chain
- First IP is always the original client
- Subsequent IPs are proxies in the chain

## Handling Multiple IPs

When `x-forwarded-for` or `x-vercel-forwarded-for` contains multiple IPs:

```
x-forwarded-for: "203.0.113.1, 198.51.100.1, 192.0.2.1"
```

The function:
1. Splits by comma
2. Trims whitespace
3. Returns the first IP (original client)

## Accuracy

- **Vercel Production**: Very accurate (uses `x-vercel-forwarded-for`)
- **Local Development**: May be `undefined` (acceptable)
- **Other Platforms**: Accurate if they set standard headers correctly

## Privacy Considerations

- IP addresses are stored for analytics purposes
- Consider GDPR/privacy regulations in your jurisdiction
- IP addresses can be anonymized if needed (store only first 3 octets)

## Testing

To verify IP extraction:

1. Check Vercel function logs for the extracted IP
2. Compare with your actual IP address
3. In development, IP may be `undefined` (expected)

## Example Headers

### With Cloudflare + Vercel

```
cf-connecting-ip: 203.0.113.42          ← Original client IP (used)
x-vercel-forwarded-for: 198.51.100.1    ← Cloudflare's IP (ignored)
x-forwarded-for: 203.0.113.42, 198.51.100.1, 192.0.2.1
```

In this case, `getClientIp()` returns `203.0.113.42` (from `cf-connecting-ip`).

### Vercel Only (No Cloudflare)

```
x-vercel-forwarded-for: 203.0.113.42    ← Original client IP (used)
x-forwarded-for: 203.0.113.42, 198.51.100.1
x-real-ip: 203.0.113.42
```

In this case, `getClientIp()` returns `203.0.113.42` (from `x-vercel-forwarded-for`).

