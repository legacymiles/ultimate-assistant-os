# syntax=docker/dockerfile:1
# ---------------------------------------------------------------------------
# The hub, self-hosted.
#
# Built for Coolify (build pack: Dockerfile) after Vercel paused the team on
# 2026-12-07 for being ~6x over the free plan's Active CPU. It runs the same on
# the laptop:
#
#   docker build -t hub --build-arg NEXT_PUBLIC_SUPABASE_URL=... .
#   docker run --env-file .env.local -p 3000:3000 -v hub-data:/app/.data hub
#
# Debian slim, NOT alpine: ffmpeg-static ships a glibc binary and `lzma` is a
# native module. Both break against musl, and Music Creator's MP3 conversion
# and EA World's tick unpacking are the two things that would fail.
# ---------------------------------------------------------------------------

FROM node:24-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:24-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# NEXT_PUBLIC_* is inlined into the browser bundle at BUILD time — the same rule
# as Vercel, and the same way to get it wrong. Miss one and the build still
# passes; it is every signed-in page that breaks, at runtime, in the browser.
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID

# `prebuild` runs scripts/timeline-log.mjs, which needs git. There is no .git in
# the image, and prebuild passes --quiet-fail, so it no-ops instead of failing.
# scripts/build-lock.mjs builds unlocked when it cannot write the temp folder.
RUN npm run build

FROM node:24-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN useradd -m -u 1001 hub

# standalone carries the traced server plus only the node_modules it needs,
# including what outputFileTracingIncludes pulls in for request-time reads:
# CLAUDE.md, aios/**, the studio skills, the Record extension, ffmpeg, lzma.
COPY --from=builder --chown=hub:hub /app/.next/standalone ./
# Not traced — Next requires these two by hand. public/ is 54 MB.
COPY --from=builder --chown=hub:hub /app/.next/static ./.next/static
COPY --from=builder --chown=hub:hub /app/public ./public
# Belt and braces: lib/jarvis/server/masterFolder.ts and lib/studio/server/skills.ts
# read these through process.cwd(), and the tracing globs only cover the routes
# under /api/jarvis. A route added outside that prefix would read an empty dir.
COPY --from=builder --chown=hub:hub /app/CLAUDE.md ./CLAUDE.md
COPY --from=builder --chown=hub:hub /app/aios ./aios
COPY --from=builder --chown=hub:hub /app/src/lib/studio/skills ./src/lib/studio/skills

# Several apps write under process.cwd()/.data at runtime — ai-rankings boards,
# client-review pushes, DTF, Inspire, Recall, Tap Safe. MOUNT A VOLUME HERE or
# every redeploy throws that away. In Coolify: Storage -> /app/.data
RUN mkdir -p /app/.data && chown hub:hub /app/.data
VOLUME /app/.data

USER hub
EXPOSE 3000
CMD ["node", "server.js"]
