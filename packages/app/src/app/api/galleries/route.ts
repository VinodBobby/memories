import { NextRequest, NextResponse } from 'next/server';
import { createAuthServer } from '@/lib/auth/server';

export async function GET(request: NextRequest) {
  try {
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Fetch user role to check if admin
    const { data: userRoleData, error: roleError } = await auth
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (roleError) {
      console.error('[Galleries API] Error fetching user role:', roleError);
    }

    const userRole = (userRoleData?.role as 'user' | 'admin') || 'user';
    const isAdmin = userRole === 'admin';

    // Debug logging
    if (process.env.NODE_ENV === 'development') {
      console.log('[Galleries API] User:', user.id, 'Role:', userRole, 'IsAdmin:', isAdmin);
    }

    // Build query - admins see all galleries, users see only their own
    let query = auth
      .from('galleries')
      .select('*')
      .eq('is_deleted', false);

    // Only filter by user_id if not admin
    if (!isAdmin) {
      query = query.eq('user_id', user.id);
    } else {
      // For admins, don't filter by user_id - RLS policy should allow viewing all
      if (process.env.NODE_ENV === 'development') {
        console.log('[Galleries API] Admin user - fetching all galleries (no user_id filter)');
      }
    }

    const { data: galleries, error } = await query.order('created_at', { ascending: false });

    if (error) {
      console.error('[Galleries API] Query error:', error);
      // If RLS error, it means the admin policy might not be applied
      if (error.message?.includes('row-level security')) {
        console.error('[Galleries API] RLS policy error - admin policy may not be applied. Run migration 004_add_admin_rls_policies.sql');
      }
    }

    if (process.env.NODE_ENV === 'development') {
      console.log('[Galleries API] Fetched galleries:', galleries?.length || 0, 'galleries');
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ galleries: galleries || [] });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to fetch galleries' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await createAuthServer();
    const {
      data: { user },
    } = await auth.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { name, description, event_date } = body;

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Gallery name is required' }, { status: 400 });
    }

    // Use creation date if event_date is not provided
    const eventDateToUse = event_date || new Date().toISOString();

    const { data: gallery, error } = await auth
      .from('galleries')
      .insert({
        user_id: user.id,
        name: name.trim(),
        description: description?.trim() || null,
        event_date: eventDateToUse,
      })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ gallery });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to create gallery' },
      { status: 500 }
    );
  }
}


