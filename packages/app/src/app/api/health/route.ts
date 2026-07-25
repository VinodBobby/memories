import { NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { getImageServiceRequestHeaders, getImageServiceServerUrl } from '@/lib/image-service';

export async function GET() {
  try {
    const health = {
      status: 'ok',
      service: 'nextjs-app',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      version: process.env.npm_package_version || '1.0.0',
      checks: {
        database: 'unknown',
        imageService: 'unknown',
      },
      diagnostics: {
        imageService: null as null | {
          host?: string;
          error?: string;
          status?: number;
          cloudflareAccessHeadersConfigured?: boolean;
          blockedBy?: string;
        },
      },
    };

    // Check database connection
    try {
      const db = await createAuthServer();
      const { error } = await db.from('galleries').select('id').limit(1);
      health.checks.database = error ? 'error' : 'ok';
    } catch (error) {
      health.checks.database = 'error';
    }

    // Check image service connection
    try {
      const imageServiceConfig = getImageServiceServerUrl({ allowPublicUrl: true });
      if (!imageServiceConfig.ok) {
        health.checks.imageService = 'error';
        health.diagnostics.imageService = { error: imageServiceConfig.error };
      } else {
        const imageServiceUrl = imageServiceConfig.imageServiceUrl;
        health.diagnostics.imageService = {
          host: new URL(imageServiceUrl).host,
          cloudflareAccessHeadersConfigured: Boolean(
            process.env.CLOUDFLARE_ACCESS_CLIENT_ID && process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET
          ),
        };

        // Create timeout controller for fetch
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);

        const response = await fetch(`${imageServiceUrl}/health`, {
          method: 'GET',
          headers: getImageServiceRequestHeaders({ 'Content-Type': 'application/json' }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);
        health.checks.imageService = response.ok ? 'ok' : 'error';
        health.diagnostics.imageService.status = response.status;
        if (response.headers.has('cf-access-domain') || response.headers.has('cf-access-aud')) {
          health.diagnostics.imageService.blockedBy = 'cloudflare-access';
        }
        if (!response.ok) {
          health.diagnostics.imageService.error = `HTTP ${response.status}`;
        }
      }
    } catch (error) {
      health.checks.imageService = 'error';
      health.diagnostics.imageService = {
        error: error instanceof Error ? error.message : 'Image service request failed',
      };
    }

    // Determine overall status
    const allChecksOk = Object.values(health.checks).every(
      (check) => check === 'ok'
    );
    const statusCode = allChecksOk ? 200 : 503;

    return NextResponse.json(health, { status: statusCode });
  } catch (error) {
    return NextResponse.json(
      {
        status: 'error',
        service: 'nextjs-app',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 503 }
    );
  }
}
