FROM node:20-slim

WORKDIR /app

RUN apt-get update && apt-get install -y \
  libvips-dev \
  curl \
  && rm -rf /var/lib/apt/lists/*

# Copy root package files for monorepo setup
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/shared/src ./packages/shared/src
COPY packages/image-service/package.json packages/image-service/tsconfig.json ./packages/image-service/

# Install pnpm and dependencies
RUN npm install -g pnpm && pnpm install --frozen-lockfile

# Copy image-service source code
COPY packages/image-service/src ./packages/image-service/src

# Build shared package first, then image-service
WORKDIR /app
RUN pnpm --filter shared build
WORKDIR /app/packages/image-service
RUN pnpm build

EXPOSE 8081

WORKDIR /app/packages/image-service
CMD ["node", "dist/index.js"]

