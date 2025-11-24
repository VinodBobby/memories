# Email Confirmation Setup

## Issue: "Email not confirmed" Error

Supabase requires email confirmation by default. When users register, they must click a confirmation link sent to their email before they can log in.

## Solutions

### Option 1: Disable Email Confirmation (Development/Testing)

For local development or testing, you can disable email confirmation:

1. Go to Supabase Dashboard
2. Navigate to **Authentication > Settings**
3. Under **Email Auth**, find **"Enable email confirmations"**
4. Toggle it **OFF**
5. Save changes

**Note:** This is not recommended for production.

### Option 2: Keep Email Confirmation (Production)

If you want to keep email confirmation enabled:

1. Users will receive a confirmation email after registration
2. They must click the link in the email to activate their account
3. The app now shows helpful messages about email confirmation

## Email Templates

You can customize the confirmation email:

1. Go to Supabase Dashboard
2. Navigate to **Authentication > Email Templates**
3. Customize the **"Confirm signup"** template
4. The confirmation link will redirect to: `${window.location.origin}/auth/callback`

## Testing Email Confirmation

### In Development

1. Use a real email address (not a test email)
2. Check your inbox (and spam folder)
3. Click the confirmation link
4. You'll be redirected to `/auth/callback` which handles the confirmation

### Using Supabase CLI (Local Testing)

If using Supabase locally:
```bash
supabase auth resend --email user@example.com --type signup
```

## Current Implementation

The app now:
- Shows a clear message when email confirmation is required
- Handles the "Email not confirmed" error gracefully
- Displays helpful instructions to users
- Redirects to login page with appropriate messages

## Troubleshooting

### User doesn't receive confirmation email

1. Check spam/junk folder
2. Verify email address is correct
3. Check Supabase logs for email delivery errors
4. Resend confirmation email from Supabase dashboard

### Confirmation link doesn't work

1. Ensure `/auth/callback` route is set up correctly
2. Check that the redirect URL matches your app URL
3. Verify the token hasn't expired (usually valid for 24 hours)




