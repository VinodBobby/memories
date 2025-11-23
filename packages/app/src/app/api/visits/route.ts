import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { logVisitSchema } from '@memories/shared';
import { getClientIp } from '@/lib/utils/ip';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validated = logVisitSchema.parse(body);

    const db = await createAuthServer();
    
    // Get client IP using Vercel-optimized extraction
    const clientIp = getClientIp(request);

    const { error } = await db.from('visits').insert({
      gallery_id: validated.gallery_id,
      photo_id: validated.photo_id,
      device_id: validated.device_id,
      ip_address: validated.ip_address || clientIp || undefined,
      user_agent: validated.user_agent || request.headers.get('user-agent') || undefined,
      referrer: validated.referrer || request.headers.get('referer') || undefined,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
}

