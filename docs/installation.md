# Installation Guide

This guide covers installing all prerequisites for the Memories project.

## Required Prerequisites

### 1. Node.js

**Check if installed:**
```bash
node --version
```

You need Node.js 20 or higher (Node.js 24 LTS recommended). If not installed:

- **macOS**: Download from [nodejs.org](https://nodejs.org/) or use Homebrew:
  ```bash
  brew install node
  ```

- **Linux (Ubuntu/Debian)**:
  ```bash
  curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
  sudo apt-get install -y nodejs
  ```

- **Windows**: Download installer from [nodejs.org](https://nodejs.org/)

**Verify installation:**
```bash
node --version  # Should show v20.x.x or higher (v24.x.x recommended)
npm --version   # Should show version number
```

### 2. pnpm

**Check if installed:**
```bash
pnpm --version
```

If you see "command not found", install pnpm using one of these methods:

#### Option 1: Using npm (Recommended)
```bash
npm install -g pnpm
```

#### Option 2: Using Homebrew (macOS)
```bash
brew install pnpm
```

#### Option 3: Using Corepack (Node.js 16.13+)
```bash
corepack enable
corepack prepare pnpm@latest --activate
```

#### Option 4: Standalone Script (All platforms)
```bash
curl -fsSL https://get.pnpm.io/install.sh | sh -
```

After installation, restart your terminal or run:
```bash
source ~/.bashrc  # Linux
# or
source ~/.zshrc   # macOS with zsh
```

**Verify installation:**
```bash
pnpm --version  # Should show 8.0.0 or higher
```

### 3. Database

You need a PostgreSQL database. Options:

- **Supabase** (Recommended for quick start): [supabase.com](https://supabase.com)
- **Local PostgreSQL**: Install and run locally
- **Other PostgreSQL providers**: Railway, Neon, etc.

### 4. System Dependencies for Image Processing (Optional)

The image service uses Sharp for image processing. On some systems, you may need:

**macOS:**
```bash
brew install vips
```

**Linux (Ubuntu/Debian):**
```bash
sudo apt-get update
sudo apt-get install libvips-dev
```

**Linux (Fedora/RHEL):**
```bash
sudo dnf install vips-devel
```

**Note**: These are usually optional as Sharp includes prebuilt binaries for most platforms.

## Troubleshooting

### "pnpm: command not found"

1. **Verify pnpm is installed:**
   ```bash
   which pnpm
   ```

2. **If not found, install using one of the methods above**

3. **Check your PATH:**
   ```bash
   echo $PATH
   ```
   Make sure the pnpm installation directory is in your PATH.

4. **Restart your terminal** after installation

5. **For macOS/Linux, reload shell config:**
   ```bash
   source ~/.zshrc   # or ~/.bashrc
   ```

### "node: command not found"

1. Install Node.js from [nodejs.org](https://nodejs.org/)
2. Restart your terminal
3. Verify: `node --version`

### Permission Errors

If you get permission errors when installing globally:

**Option 1: Use sudo (not recommended)**
```bash
sudo npm install -g pnpm
```

**Option 2: Fix npm permissions (Recommended)**
```bash
mkdir ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.zshrc  # or ~/.bashrc
source ~/.zshrc  # or ~/.bashrc
npm install -g pnpm
```

### Sharp Installation Issues

If image processing fails:

1. **Check system dependencies are installed** (see above)
2. **Clear npm/pnpm cache:**
   ```bash
   pnpm store prune
   ```
3. **Rebuild Sharp:**
   ```bash
   cd packages/image-service
   pnpm rebuild sharp
   ```

## Next Steps

Once all prerequisites are installed:

1. Clone the repository
2. Install dependencies: `pnpm install`
3. Set up environment variables
4. Start development: `pnpm dev`

See [README.md](../README.md) for the full setup guide.




