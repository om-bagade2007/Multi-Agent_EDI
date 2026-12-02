# syntax=docker/dockerfile:1

FROM node:24-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for deterministic dependency caching
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY agents/package.json ./agents/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY admin/package.json ./admin/
COPY mobile/package.json ./mobile/

RUN npm ci --ignore-scripts --workspace=shared --workspace=agents --workspace=backend --include-workspace-root

# Copy backend-required workspace sources and configs
COPY shared ./shared
COPY agents ./agents
COPY backend ./backend

RUN npm run build --workspace=shared \
  && npm run build --workspace=agents \
  && npm run build --workspace=backend

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=8080

COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY agents/package.json ./agents/
COPY backend/package.json ./backend/
COPY frontend/package.json ./frontend/
COPY admin/package.json ./admin/
COPY mobile/package.json ./mobile/

RUN npm ci --omit=dev --ignore-scripts --workspace=shared --workspace=agents --workspace=backend --include-workspace-root \
  && npm cache clean --force

COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/agents/dist ./agents/dist
COPY --from=builder /app/backend/dist ./backend/dist

# Ensure non-root runtime user owns app directory
RUN mkdir -p /app/uploads/evidence && chown -R node:node /app
USER node

EXPOSE 8080

CMD ["node", "backend/dist/server.js"]
