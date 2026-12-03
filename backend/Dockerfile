# syntax=docker/dockerfile:1
# Contexto de build: la raíz del monorepo (el lockfile de pnpm vive allí).
# Imagen de producción: el backend sirve la API y el frontend compilado (frontend/dist).
# Frontend y dependencias del backend van en etapas separadas: un cambio en uno
# no invalida la caché del otro, y el código fuente se copia al final.

FROM node:24-slim AS base
WORKDIR /app
RUN npm install -g pnpm@12.14.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# 1a. Frontend: deps solo si cambia su package.json o el lockfile; luego compila.
FROM base AS frontend
COPY frontend/package.json frontend/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
	pnpm install --frozen-lockfile --filter frontend...
COPY frontend frontend
# Vite lo fija al compilar; vacío, la web no envía errores.
ARG VITE_SENTRY_DSN=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
RUN pnpm --filter frontend build

# 1b. Backend: solo dependencias. El postinstall (prisma generate) necesita el
# schema, pero no las migraciones ni los seeds: así no invalidan esta capa.
FROM base AS backend-deps
COPY backend/package.json backend/prisma.config.ts backend/
COPY backend/prisma/schema.prisma backend/prisma/
RUN --mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store \
	pnpm install --frozen-lockfile --filter backend...

# 2. Runtime: sólo Bun. Se conservan las devDependencies del backend porque el CLI
# de Prisma (migrate deploy) es una de ellas.
FROM oven/bun:1.4.3-slim
WORKDIR /app

COPY --from=backend-deps /app/node_modules node_modules
# backend/ trae node_modules y el cliente generado (src/generated).
COPY --from=backend-deps /app/backend backend
COPY --from=frontend /app/frontend/dist frontend/dist
COPY backend backend

ENV NODE_ENV=prod
WORKDIR /app/backend
EXPOSE 3000

# Las migraciones las aplica el servicio `migrate` del docker-compose.
CMD ["bun", "src/index.ts"]
