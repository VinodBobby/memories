FROM node:24-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
  libvips-dev \
  imagemagick \
  libmagickwand-dev \
  curl \
  && rm -rf /var/lib/apt/lists/*

# Install pnpm globally (version 9 to match lockfile version 9.0)
RUN npm install -g pnpm@9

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
    pnpm --filter image-service build && \
    test -f /app/packages/image-service/dist/index.js || (echo "ERROR: image-service/dist/index.js not found after build" && ls -la /app/packages/image-service/ && exit 1) && \
    echo "✅ Image-service package built successfully" && \
    ls -la /app/packages/image-service/dist/

EXPOSE 8081

WORKDIR /app/packages/image-service
CMD ["node", "dist/index.js"]

