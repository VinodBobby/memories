import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';
import { isAdmin } from '@/lib/auth/roles';

// GET: Get all users with roles (admin only)
export async function GET(request: NextRequest) {
  try {
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Verify admin
    const userIsAdmin = await isAdmin(user.id);
    if (!userIsAdmin) {
      return NextResponse.json(
        { error: 'Forbidden: Admin access required' },
        { status: 403 }
      );
    }

    const { data: usersData, error: usersError } = await auth
      .from('users')
      .select('*')
      .order('created_at', { ascending: false });

    if (usersError) {
      throw new Error(`Failed to fetch users: ${usersError.message}`);
    }

    // Get user emails from auth (we'll need to use service role for this)
    // For now, return what we have and let the frontend handle it
    const users = usersData?.map((user) => ({
      id: user.id,
      role: user.role,
      created_at: user.created_at,
      updated_at: user.updated_at,
    })) || [];

    // Cache for 30 seconds to reduce function invocations
    // Admin page may refresh, but user list doesn't change frequently
    const response = NextResponse.json({ users });
    response.headers.set('Cache-Control', 'private, max-age=30, stale-while-revalidate=60');
    return response;
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch users' },
      { status: 500 }
    );
  }
}

