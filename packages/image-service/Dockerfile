FROM node:26-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
  libvips-dev \
  imagemagick \
  libmagickwand-dev \
  ffmpeg \
  curl \
  && rm -rf /var/lib/apt/lists/*

# Install the pnpm version used to generate the lockfile.
RUN npm install -g pnpm@11.17.0

# Copy root package files for monorepo setup
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.json ./

# Copy shared package files
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/shared/src ./packages/shared/src

# Copy image-service package files
COPY packages/image-service/package.json packages/image-service/tsconfig.json ./packages/image-service/
COPY packages/image-service/src ./packages/image-service/src

# Verify source files are present
RUN test -f /app/packages/image-service/src/index.ts || (echo "ERROR: Source file index.ts not found" && exit 1)

# Install dependencies
RUN pnpm install --frozen-lockfile

# Build shared package first, then image-service
# Verify each build step succeeds and output exists
RUN echo "Building shared package..." && \
  pnpm --filter shared build && \
  test -f /app/packages/shared/dist/index.js || (echo "ERROR: shared/dist/index.js not found after build" && ls -la /app/packages/shared/ && exit 1) && \
  echo "✅ Shared package built successfully"

RUN echo "Building image-service package..." && \
  cd /app/packages/image-service && \
  pnpm build || ( \
  echo "ERROR: Build command failed" && \
  echo "Attempting to run TypeScript directly for error details..." && \
  npx tsc 2>&1 || true && \
  exit 1 \
  ) && \
  ( \
  if [ -f /app/packages/image-service/dist/index.js ]; then \
  echo "✅ Found dist/index.js"; \
  elif [ -f /app/packages/image-service/dist/image-service/src/index.js ]; then \
  echo "Moving files from nested structure..." && \
  mv /app/packages/image-service/dist/image-service/src/* /app/packages/image-service/dist/ && \
  rm -rf /app/packages/image-service/dist/image-service /app/packages/image-service/dist/shared; \
  elif [ -f /app/packages/image-service/dist/src/index.js ]; then \
  echo "Moving files from src subdirectory..." && \
  mv /app/packages/image-service/dist/src/* /app/packages/image-service/dist/ && \
  rm -rf /app/packages/image-service/dist/src; \
  else \
  echo "ERROR: index.js not found in any expected location" && \
  echo "Searching for index.js..." && \
  find /app/packages/image-service/dist -name "index.js" -type f 2>&1 || echo "No index.js found" && \
  echo "Contents of dist:" && \
  ls -laR /app/packages/image-service/dist/ 2>&1 || echo "dist does not exist" && \
  exit 1; \
  fi \
  ) && \
  test -f /app/packages/image-service/dist/index.js || ( \
  echo "ERROR: dist/index.js still not found after reorganization" && \
  exit 1 \
  ) && \
  echo "✅ Image-service package built successfully" && \
  ls -la /app/packages/image-service/dist/

EXPOSE 8081

# The production service runs Node directly and does not need package-manager tooling.
RUN rm -rf /usr/local/lib/node_modules/corepack \
  /usr/local/lib/node_modules/npm \
  /usr/local/lib/node_modules/pnpm \
  /usr/local/bin/corepack \
  /usr/local/bin/npm \
  /usr/local/bin/npx \
  /usr/local/bin/pnpm \
  /usr/local/bin/pnpx

WORKDIR /app/packages/image-service
CMD ["node", "dist/index.js"]

