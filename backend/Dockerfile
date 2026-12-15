# Backend image for Abaya Dhana Yathra.
# Build from the PROJECT ROOT (not from backend/), because the image also needs
# database/migrations:   docker compose --profile app up -d --build
#
# Two stages ("multi-stage build"):
#   1. build   : has TypeScript and all dev tools, turns src/*.ts into dist/*.js
#   2. runtime : only the compiled JavaScript + production packages, so it is smaller and safer

# ---------- Stage 1: build ----------
# Debian "slim", not Alpine: the photo library (sharp) and its prebuilt binaries are simplest here.
FROM node:22-slim AS build
WORKDIR /app/backend

# Copy only the package files first. Docker caches this step, so "npm ci" re-runs
# only when dependencies change, not on every code change.
COPY backend/package.json backend/package-lock.json ./
RUN npm ci

COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

# ---------- Stage 2: runtime ----------
FROM node:22-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/backend/dist ./dist
# migrate.js looks for ../../../database/migrations from dist/db/, i.e. /app/database/migrations
COPY database/migrations /app/database/migrations

# Never run as root inside the container. The "node" user already exists in this image.
RUN mkdir -p /app/backend/uploads /app/backend/private-uploads \
 && chown -R node:node /app/backend/uploads /app/backend/private-uploads
USER node

EXPOSE 4000

# Docker marks the container "healthy" only when the API answers.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://localhost:4000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Apply any new database migrations first, then start the API.
# "exec" makes node the main process, so it receives Docker's stop signal and shuts down cleanly.
CMD ["sh", "-c", "node dist/db/migrate.js up && exec node dist/server.js"]
