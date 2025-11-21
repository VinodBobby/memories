import { NextResponse } from 'next/server';
import { createDatabaseClient } from '@/lib/database/client';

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
    };

    // Check database connection
    try {
      const db = createDatabaseClient();
      const { error } = await db.from('galleries').select('id').limit(1);
      health.checks.database = error ? 'error' : 'ok';
    } catch (error) {
      health.checks.database = 'error';
    }

    // Check image service connection
    try {
      const imageServiceUrl =
        process.env.NEXT_PUBLIC_IMAGE_SERVICE_URL || 'http://localhost:8081';
      
      // Create timeout controller for fetch
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3000);
      
      const response = await fetch(`${imageServiceUrl}/health`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
      });
      
      clearTimeout(timeoutId);
      health.checks.imageService = response.ok ? 'ok' : 'error';
    } catch (error) {
      health.checks.imageService = 'error';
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

