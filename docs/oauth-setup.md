# OAuth Social Authentication Setup

This application supports multiple OAuth providers for social authentication. Users can sign in using their existing accounts from:

- **Google**
- **Microsoft (Azure AD)**
- **Facebook**
- **X (Twitter)**
- **GitHub**
- **Apple**

## Quick Start

1. **Get your Supabase project reference**: Find it in your Supabase Dashboard URL or project settings
2. **Configure redirect URL in Supabase**: Go to **Authentication** → **URL Configuration** → Add your app's callback URL:
   - Production: `https://your-domain.com/api/auth/callback`
   - Development: `http://localhost:3000/api/auth/callback`
3. **Get Client ID and Secret** from each provider (see detailed instructions below)
4. **Enable and configure** in Supabase Dashboard → **Authentication** → **Providers**
5. **Add redirect URL in provider console**: `https://<your-project-ref>.supabase.co/auth/v1/callback`

**Important**: You must configure the redirect URL in both:
- Supabase Dashboard (Authentication → URL Configuration) - for your app's callback
- OAuth Provider Console - for Supabase's callback

---

## How to Get Client ID and Client Secret

### Google

#### Step 1: Create Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click the project dropdown at the top
3. Click **New Project**
4. Enter a project name (e.g., "Memories App")
5. Click **Create**

#### Step 2: Configure OAuth Consent Screen

1. In the left sidebar, go to **APIs & Services** > **OAuth consent screen**
2. Select **External** (unless you have a Google Workspace)
3. Click **Create**
4. Fill in the required fields:
   - **App name**: Memories (or your app name)
   - **User support email**: Your email
   - **Developer contact information**: Your email
5. Click **Save and Continue**
6. On **Scopes** page, click **Save and Continue** (no scopes needed for basic login)
7. On **Test users** page, click **Save and Continue** (skip for now)
8. Click **Back to Dashboard**

#### Step 3: Create OAuth Credentials

1. Go to **APIs & Services** > **Credentials**
2. Click **+ Create Credentials** > **OAuth client ID**
3. Select **Web application** as the application type
4. Give it a name (e.g., "Memories Web Client")
5. Under **Authorized redirect URIs**, click **+ Add URI**
6. Add your Supabase callback URL:
   ```
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
   Replace `<your-project-ref>` with your actual Supabase project reference
7. Click **Create**
8. **Copy the Client ID and Client Secret** (you'll need these for Supabase)

#### Step 4: Configure in Supabase

1. Go to Supabase Dashboard → **Authentication** → **Providers**
2. Find **Google** and toggle it **ON**
3. Paste your **Client ID** and **Client Secret**
4. Click **Save**

---

### Microsoft (Azure AD)

#### Step 1: Create Azure App Registration

1. Go to [Azure Portal](https://portal.azure.com/)
2. Sign in with your Microsoft account
3. Search for **Azure Active Directory** in the top search bar
4. Click on **Azure Active Directory** (or **Microsoft Entra ID**)
5. In the left sidebar, click **App registrations**
6. Click **+ New registration**

#### Step 2: Register Your Application

1. **Name**: Enter "Memories App" (or your app name)
2. **Supported account types**: 
   - Select **Accounts in any organizational directory and personal Microsoft accounts**
3. **Redirect URI**:
   - Platform: **Web**
   - URI: `https://<your-project-ref>.supabase.co/auth/v1/callback`
4. Click **Register**

#### Step 3: Get Client ID and Secret

1. After registration, you'll see the **Overview** page
2. **Copy the Application (client) ID** - this is your Client ID
3. In the left sidebar, go to **Certificates & secrets**
4. Click **+ New client secret**
5. Add a description (e.g., "Supabase OAuth")
6. Choose expiration (recommend 24 months)
7. Click **Add**
8. **Copy the Value** immediately (this is your Client Secret - you can only see it once!)

#### Step 4: Configure in Supabase

1. Go to Supabase Dashboard → **Authentication** → **Providers**
2. Find **Azure** and toggle it **ON**
3. Paste your **Client ID** (Application ID) and **Client Secret** (the Value you copied)
4. Click **Save**

---

### Facebook

#### Step 1: Create Facebook App

1. Go to [Facebook Developers](https://developers.facebook.com/)
2. Click **My Apps** in the top right
3. Click **Create App**
4. Select **Consumer** as the app type
5. Enter app details:
   - **App name**: Memories (or your app name)
   - **App contact email**: Your email
6. Click **Create App**

#### Step 2: Add Facebook Login

1. In the app dashboard, find **Add a Product**
2. Click **Set Up** on **Facebook Login**
3. Select **Web** platform
4. Enter your site URL (can be a placeholder for now)
5. Click **Save**

#### Step 3: Configure Settings

1. In the left sidebar, go to **Settings** > **Basic**
2. **Copy the App ID** - this is your Client ID
3. **Copy the App Secret** - click **Show** next to App Secret to reveal it
4. Scroll down to **Add Platform** if needed
5. Under **Valid OAuth Redirect URIs**, add:
   ```
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
6. Click **Save Changes**

#### Step 4: Configure in Supabase

1. Go to Supabase Dashboard → **Authentication** → **Providers**
2. Find **Facebook** and toggle it **ON**
3. Paste your **App ID** and **App Secret**
4. Click **Save**

---

### X (Twitter)

#### Step 1: Create Twitter Developer Account

1. Go to [Twitter Developer Portal](https://developer.twitter.com/)
2. Sign in with your Twitter account
3. Click **Sign up** for developer access (if not already done)
4. Complete the application form:
   - Describe your use case
   - Accept terms and conditions
5. Wait for approval (usually instant for basic use)

#### Step 2: Create App

1. Go to [Twitter Developer Portal](https://developer.twitter.com/en/portal/dashboard)
2. Click **+ Create Project** or **+ Create App**
3. Fill in the details:
   - **App name**: Memories (or your app name)
   - **App environment**: Development (or Production)
4. Click **Create**

#### Step 3: Configure OAuth Settings

1. In your app dashboard, go to **User authentication settings**
2. Click **Set up**
3. Select **Web App, Automated App or Bot**
4. **App permissions**: Select **Read** (minimum) or **Read and Write** if needed
5. **Type of App**: Web App
6. **App info**:
   - **Callback URI / Redirect URL**: 
     ```
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
   - **Website URL**: Your website URL
7. Click **Save**

#### Step 4: Get Credentials

1. Go to **Keys and tokens** tab
2. **Copy the API Key** - this is your Client ID
3. **Copy the API Key Secret** - this is your Client Secret
4. (Optional) Generate **Access Token and Secret** if needed for API calls

#### Step 5: Configure in Supabase

1. Go to Supabase Dashboard → **Authentication** → **Providers**
2. Find **Twitter** and toggle it **ON**
3. Paste your **API Key** (Client ID) and **API Key Secret** (Client Secret)
4. Click **Save**

---

### GitHub

#### Step 1: Create OAuth App

1. Go to [GitHub Developer Settings](https://github.com/settings/developers)
2. Sign in to GitHub
3. Click **OAuth Apps** in the left sidebar
4. Click **New OAuth App**

#### Step 2: Configure OAuth App

1. **Application name**: Memories (or your app name)
2. **Homepage URL**: Your website URL (can be a placeholder)
3. **Authorization callback URL**: 
   ```
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
4. Click **Register application**

#### Step 3: Get Credentials

1. After creating, you'll see the app details page
2. **Copy the Client ID** (shown on the page)
3. Click **Generate a new client secret**
4. **Copy the Client secret** immediately (you can only see it once!)

#### Step 4: Configure in Supabase

1. Go to Supabase Dashboard → **Authentication** → **Providers**
2. Find **GitHub** and toggle it **ON**
3. Paste your **Client ID** and **Client Secret**
4. Click **Save**

---

### Apple

#### Step 1: Enroll in Apple Developer Program

1. Go to [Apple Developer Portal](https://developer.apple.com/)
2. Sign in with your Apple ID
3. Enroll in the **Apple Developer Program** ($99/year) if not already enrolled
4. Wait for approval (can take 24-48 hours)

#### Step 2: Create App ID

1. Go to [Apple Developer Portal](https://developer.apple.com/account/)
2. Navigate to **Certificates, Identifiers & Profiles**
3. Click **Identifiers** in the left sidebar
4. Click the **+** button
5. Select **App IDs** and click **Continue**
6. Select **App** and click **Continue**
7. Fill in:
   - **Description**: Memories App
   - **Bundle ID**: Use reverse domain notation (e.g., `com.yourcompany.memories`)
8. Enable **Sign in with Apple** capability
9. Click **Continue** and **Register**

#### Step 3: Create Services ID

1. Still in **Identifiers**, click the **+** button again
2. Select **Services IDs** and click **Continue**
3. Fill in:
   - **Description**: Memories Web Service
   - **Identifier**: Use reverse domain notation (e.g., `com.yourcompany.memories.web`)
4. Enable **Sign in with Apple**
5. Click **Configure** next to Sign in with Apple
6. **Primary App ID**: Select the App ID you created
7. **Website URLs**:
   - **Domains and Subdomains**: Your domain (e.g., `yourdomain.com`)
   - **Return URLs**: 
     ```
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
8. Click **Save**, then **Continue**, then **Register**

#### Step 4: Create Key

1. In the left sidebar, go to **Keys**
2. Click the **+** button
3. **Key Name**: Sign in with Apple Key
4. Enable **Sign in with Apple**
5. Click **Configure** and select your Primary App ID
6. Click **Save**, then **Continue**, then **Register**
7. **Download the key file** (`.p8` file) - you can only download it once!
8. **Copy the Key ID** (shown on the page)

#### Step 5: Get Team ID

1. In the top right of Apple Developer Portal, click your name/account
2. Your **Team ID** is displayed (10-character string)
3. Copy it

#### Step 6: Configure in Supabase

1. Go to Supabase Dashboard → **Authentication** → **Providers**
2. Find **Apple** and toggle it **ON**
3. Fill in:
   - **Services ID**: The Services ID you created (e.g., `com.yourcompany.memories.web`)
   - **Team ID**: Your Team ID
   - **Key ID**: The Key ID from step 4
   - **Private Key**: Open the downloaded `.p8` file and copy its entire contents
4. Click **Save**

---

## Finding Your Supabase Project Reference

Your Supabase project reference is needed for the redirect URLs. To find it:

1. Go to your Supabase Dashboard
2. Look at the URL: `https://supabase.com/dashboard/project/<project-ref>`
3. The `<project-ref>` is your project reference
4. Or go to **Settings** > **General** and find **Reference ID**

---

## Testing OAuth Providers

After configuring each provider:

1. Navigate to your login page
2. Click on an OAuth provider button
3. You should be redirected to the provider's login page
4. After logging in, you'll be redirected back to your app
5. Your account should be automatically created

---

## Common Issues and Solutions

### "Redirect URI mismatch"

**Problem**: The redirect URI doesn't match between provider and Supabase

**Solution**: 
- Ensure the redirect URI in the provider console exactly matches: `https://<project-ref>.supabase.co/auth/v1/callback`
- Check for trailing slashes, http vs https, and exact spelling
- Wait a few minutes after updating - some providers cache redirect URIs

### "Invalid client credentials"

**Problem**: Client ID or Secret is incorrect

**Solution**:
- Double-check you copied the entire Client ID and Secret
- Ensure there are no extra spaces or line breaks
- For Apple, make sure the private key includes the full contents of the `.p8` file including headers

### "Provider not enabled"

**Problem**: Provider is not enabled in Supabase

**Solution**:
- Go to Supabase Dashboard → Authentication → Providers
- Toggle the provider ON
- Make sure Client ID and Secret are filled in
- Click Save

### "OAuth consent screen not configured" (Google)

**Problem**: Google requires OAuth consent screen to be configured first

**Solution**:
- Go to Google Cloud Console → APIs & Services → OAuth consent screen
- Complete all required fields
- Save and wait a few minutes for changes to propagate

---

## Security Best Practices

1. **Never commit secrets**: Keep Client IDs and Secrets in environment variables or Supabase Dashboard only
2. **Use HTTPS**: Always use HTTPS in production redirect URLs
3. **Limit scopes**: Only request minimum scopes needed from OAuth providers
4. **Rotate secrets**: Periodically rotate client secrets (especially if compromised)
5. **Monitor usage**: Check OAuth provider dashboards regularly for unusual activity
6. **Use environment-specific apps**: Create separate OAuth apps for development and production

---

## Local Development

For local development, you can use:

- **Supabase local instance**: `http://localhost:54321/auth/v1/callback`
- **Or your local domain**: `http://localhost:3000/api/auth/callback` (if using custom callback)

Make sure to add these URLs to your OAuth provider's authorized redirect URIs.

#### Microsoft (Azure AD)

1. Go to [Azure Portal](https://portal.azure.com/)
2. Navigate to **Azure Active Directory** > **App registrations**
3. Click **New registration**
4. Set a name and select supported account types
5. Add redirect URI:
   - `https://<your-project-ref>.supabase.co/auth/v1/callback`
6. Go to **Certificates & secrets** and create a new client secret
7. Copy the **Application (client) ID** and **Client secret value**
8. In Supabase Dashboard, paste these into the Azure provider settings

#### Facebook

1. Go to [Facebook Developers](https://developers.facebook.com/)
2. Create a new app or select an existing one
3. Add **Facebook Login** product
4. Go to **Settings** > **Basic**
5. Add authorized OAuth redirect URIs:
   - `https://<your-project-ref>.supabase.co/auth/v1/callback`
6. Go to **Settings** > **Basic** and copy **App ID** and **App Secret**
7. In Supabase Dashboard, paste these into the Facebook provider settings

#### X (Twitter)

1. Go to [Twitter Developer Portal](https://developer.twitter.com/)
2. Create a new app or select an existing one
3. Go to **App settings** > **User authentication settings**
4. Enable OAuth 2.0
5. Add callback URI:
   - `https://<your-project-ref>.supabase.co/auth/v1/callback`
6. Copy the **Client ID** and **Client Secret**
7. In Supabase Dashboard, paste these into the Twitter provider settings

#### GitHub

1. Go to [GitHub Developer Settings](https://github.com/settings/developers)
2. Click **New OAuth App**
3. Set application name and homepage URL
4. Set authorization callback URL:
   - `https://<your-project-ref>.supabase.co/auth/v1/callback`
5. Copy the **Client ID** and generate a **Client Secret**
6. In Supabase Dashboard, paste these into the GitHub provider settings

#### Apple

1. Go to [Apple Developer Portal](https://developer.apple.com/)
2. Navigate to **Certificates, Identifiers & Profiles**
3. Create a new **Services ID**
4. Enable **Sign in with Apple**
5. Configure domains and redirect URLs:
   - `https://<your-project-ref>.supabase.co/auth/v1/callback`
6. Create a **Key** for Sign in with Apple
7. Download the key file (`.p8`)
8. In Supabase Dashboard, provide:
   - **Services ID**
   - **Team ID**
   - **Key ID**
   - **Private Key** (contents of the `.p8` file)

## Testing OAuth Providers

1. Navigate to the login page
2. Click on any OAuth provider button
3. You should be redirected to the provider's authentication page
4. After authentication, you'll be redirected back to the application
5. The user account will be automatically created if it doesn't exist

## Important Notes

- **Redirect URLs**: Make sure the redirect URLs match exactly in both the provider's console and Supabase settings
- **HTTPS Required**: Most providers require HTTPS for production redirect URLs
- **User Creation**: OAuth users are automatically created in the `auth.users` table and a corresponding entry is created in the `api.users` table via the callback handler
- **Email Verification**: OAuth providers typically provide verified emails, so email confirmation may be skipped
- **Profile Data**: User profile data (name, email, avatar) is automatically synced from the OAuth provider

## Troubleshooting

### Common Issues

1. **"Redirect URI mismatch"**
   - Ensure the redirect URI in the provider console exactly matches: `https://<project-ref>.supabase.co/auth/v1/callback`

2. **"Invalid client credentials"**
   - Double-check that Client ID and Client Secret are copied correctly
   - Ensure there are no extra spaces or line breaks

3. **"Provider not enabled"**
   - Verify the provider is enabled in Supabase Dashboard > Authentication > Providers

4. **"User not created in api.users table"**
   - Check the `/api/auth/callback` route logs
   - Verify the webhook or callback handler is working correctly

## Security Best Practices

1. **Never commit secrets**: Keep Client IDs and Secrets in environment variables
2. **Use HTTPS**: Always use HTTPS in production
3. **Limit scopes**: Only request the minimum scopes needed from OAuth providers
4. **Monitor usage**: Regularly check OAuth provider dashboards for unusual activity
5. **Rotate secrets**: Periodically rotate client secrets for security

