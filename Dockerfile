# EXXY portal — multi-stage build.
#
# Stage 1 (builder): installs npm dependencies. We keep this separate so the
# runtime image doesn't carry npm cache, build tools, or the source tree.
#
# Stage 2 (runtime): copies the app + node_modules onto a slim Node image.
#
# Persistence: mount /app/data as a volume. The portal writes the SQLite DB,
# project assets, and staged AI images there.

# --- stage 1: dependencies ---------------------------------------------------
FROM node:20-bookworm-slim AS builder

WORKDIR /build

# Install build deps for better-sqlite3 (not used here, but kept in case the
# stack switches drivers). sql.js is pure WASM and needs no native build.
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev --no-audit --no-fund

# --- stage 2: runtime --------------------------------------------------------
FROM node:20-bookworm-slim

# Run as non-root. The exxy user owns /app and the data volume.
RUN groupadd --system exxy \
 && useradd  --system --gid exxy --home /app --shell /usr/sbin/nologin exxy

WORKDIR /app

# Copy the app. node_modules from the builder stage carries only production
# deps (better-sqlite3 would need its native build copied here too — see
# note above).
COPY --from=builder /build/node_modules ./node_modules
COPY package.json ./
COPY server.js ./
COPY lib ./lib
COPY routes ./routes
COPY public ./public
COPY data ./data

# Ensure the data dir is writable by exxy even if the volume is freshly
# created. Newer Docker handles perms via --user, but this makes the
# anonymous case Just Work.
RUN chown -R exxy:exxy /app

ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_FILE=./data/exxy.db

EXPOSE 3000

USER exxy

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]