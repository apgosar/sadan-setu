# Sadan Setu: one image for Cloud Run (and any other Docker host). Built by deploy-cloudrun.ps1 through Cloud Build
# (cloudbuild.yaml), or by hand:
#   docker build --build-arg BUILD_SHA=$(git rev-parse --short HEAD) -t sadan-setu .
FROM node:24-slim AS base

# OpenSSL for Prisma; Chromium for the PDF bills, receipts and comparison (Puppeteer); fonts so those PDFs show the rupee
# sign, Devanagari names and Arial-sized text (Liberation stands in for Arial)
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    wget \
    chromium \
    fonts-liberation \
    fonts-dejavu-core \
    fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV NEXT_TELEMETRY_DISABLED=1

# Dependencies
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Build
FROM base AS builder
WORKDIR /app
# Shown in the About box and in /api/health. Without APP_VERSION the version comes from package.json.
ARG BUILD_SHA=""
ENV BUILD_SHA=$BUILD_SHA
ARG APP_VERSION=""
ENV APP_VERSION=$APP_VERSION
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

# The image that runs
FROM base AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV HOSTNAME="0.0.0.0"

# Run as a user without root rights
RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs --create-home nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# prisma/ and the full node_modules are for the jobs that run on this image: "prisma migrate deploy" and creating the
# first platform admin (deploy-cloudrun.ps1)
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma
COPY --from=builder --chown=nextjs:nodejs /app/package.json ./package.json
COPY --from=builder --chown=nextjs:nodejs /app/node_modules ./node_modules

# Uploaded files when STORAGE_PROVIDER=local (LOCAL_STORAGE_DIR=/data/files). Cloud Run uses Cloud Storage instead.
RUN mkdir -p /data/files && chown -R nextjs:nodejs /data

USER nextjs
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD wget -qO- http://localhost:8080/api/health || exit 1

CMD ["node", "server.js"]
