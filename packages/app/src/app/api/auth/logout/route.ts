import { NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';

export async function POST() {
  const auth = await createAuthServer();
  await auth.auth.signOut();
  return NextResponse.json({ success: true });
}
