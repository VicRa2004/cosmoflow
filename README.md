# Cosmoflow (monorepo)

Monorepo de **Cosmoflow** (`v0.18.0`) con cuatro piezas en la raíz —sin `apps/` ni `packages/`—:

- **`backend/`**: API REST hexagonal (Bun + Hono + Prisma 7 + PostgreSQL), OpenAPI, SSE y servidor MCP.
- **`frontend/`**: aplicación web y PWA (Vite 8 + React 19 + TanStack Suite + Tailwind CSS v4).
- **`mobile/`**: app nativa Android/iOS en Flutter (proyecto independiente con modo sin conexión en SQLite).
- **`desktop/`**: cliente nativo de escritorio en Rust + GPUI (`gpui-kit`), sin WebView.

- Gestión e instalación JS/TS: **pnpm** desde la raíz (única fuente de verdad: `pnpm-lock.yaml`).
- Ejecución del backend: **Bun**.
- Linter/formatter: **Biome** en la raíz para `backend/` y `frontend/`.
- Reglas completas y convenciones del equipo: [AGENTS.md](AGENTS.md), [backend/AGENTS.md](backend/AGENTS.md), [frontend/AGENTS.md](frontend/AGENTS.md), [mobile/AGENTS.md](mobile/AGENTS.md) y [desktop/AGENTS.md](desktop/AGENTS.md).

---

## Usar como template

**1. Crear el proyecto.** En GitHub, *Use this template* → clona tu repo nuevo y ejecuta:

```bash
pnpm init:project   # pide nombre del proyecto, nombre de la BD y título de la API
pnpm install && pnpm verify
```

Sustituye el nombre del template en paquetes, BD, título de la API (Scalar), docs y CI, y lista los archivos cambiados. Es idempotente: si ya está renombrado, no hace nada. No toca módulos ni migraciones.

**2. Recibir mejoras del template.** Se añade el template como remoto y se traen los commits que interesen con `cherry-pick` (los mensajes siguen Conventional Commits, así que `git log` basta para elegir):

```bash
git remote add template git@github.com:VicRa2004/hexacore.git   # una sola vez
git fetch template
git log --oneline HEAD..template/main     # qué hay de nuevo (filtra con --grep "^fix")
git cherry-pick <sha>                     # o un rango: <sha-viejo>^..<sha-nuevo>
```

En conflictos, el nombre del template frente al de tu proyecto es lo esperable: conserva el tuyo. No uses `git merge template/main`: el historial del proyecto nuevo no comparte raíz con el template.

---

## Licencia

Este proyecto está bajo la Licencia MIT - mira el archivo [LICENCE.md](LICENCE.md) para detalles.

## Stack

| Capa                      | Tecnología                                                                |
| ------------------------- | ------------------------------------------------------------------------- |
| Monorepo & instalación    | [pnpm](https://pnpm.io/) v12+ (workspaces: `backend`, `frontend`, `desktop`) |
| Backend runtime           | [Bun](https://bun.sh/) v1.4+ (solo ejecución)                             |
| Lenguaje backend/web      | TypeScript (modo estricto)                                                |
| Framework Web / API       | Hono (`@hono/zod-openapi`) · Scalar · MCP SDK                             |
| Base de datos & ORM       | PostgreSQL · Prisma v7 (`@prisma/adapter-pg`, pinnado a `7.x`)            |
| Inyección de dependencias | Composition root por módulo (`DependencyContainer` propio, sin librería)  |
| Validación                | Zod v4                                                                    |
| Auth & Seguridad          | JWT · Refresh token rotatorio · 2FA (TOTP) · Google OAuth · Bcrypt · CORS |
| Linter / Formatter        | Biome (raíz, `biome.json`)                                                |
| Frontend                  | Vite 8 · React 19 · TanStack Suite (Router, Query, Form) · Tailwind v4    |
| Mobile (`mobile/`)        | Flutter · Dart 3 · Dio · GoRouter · SQLite (`sqflite`) · FCM              |
| Desktop (`desktop/`)      | Rust (edition 2024) · GPUI (`gpui-kit`) · `ureq` · `keyring`              |

---

## Estructura

```text
AGENTS.md / biome.json / package.json / pnpm-workspace.yaml / CHANGELOG.md
backend/
├── src/                     # Servidor, núcleo compartido y módulos de negocio
│   ├── core/                # Abstracciones base, usuario (transversal), config
│   └── modules/             # auth, autorizacion, tarea, nota, organizacion, mcp, ...
├── prisma/                  # Esquemas, migraciones y seeds
├── scripts/                 # create-admin.ts, export-openapi.ts, gen-module.ts, test-e2e.ts
└── Dockerfile / .env.example
frontend/                    # Vite + React 19 + TanStack Suite + Tailwind v4 + Playwright E2E
mobile/                      # Flutter (Android/iOS), proyecto independiente fuera de pnpm-workspace
desktop/                     # Rust + GPUI, cliente nativo multiplataforma
docs/                        # ADRs (decisions/), actualizaciones.md, google-play.md, escalado.md, respaldos.md
```

---

## Requisitos

- **Backend y Frontend:** pnpm v12+ (ver `packageManager` en `package.json`), Bun v1.4+ y PostgreSQL (local o Docker).
- **Mobile (`mobile/`):** Flutter / Dart SDK (`^3.13.5`) y herramientas de Android/iOS. Ver [mobile/AGENTS.md](mobile/AGENTS.md).
- **Desktop (`desktop/`):** Rust (rustup/Cargo) y librerías gráficas de sistema (Linux: Wayland/X11/Vulkan; macOS: Xcode; Windows: MSVC + Windows SDK). Ver [desktop/AGENTS.md](desktop/AGENTS.md).

---

## Setup

**1. Instalar dependencias (desde la raíz, con pnpm)**

```bash
pnpm install
```

> Prohibido `bun install` / `bun add`. Para añadir paquetes: `pnpm add -E <paquete> --filter backend` (o `--filter frontend`).

**2. Variables de entorno**

```bash
cp backend/.env.example backend/.env
```

Los valores de ejemplo ya apuntan al PostgreSQL de `docker-compose.dev.yml`. Si usas otra instancia, ajusta `DATABASE_URL`. El backend lee `.env` con `dotenv`.

**3. Base de datos**

```bash
pnpm db:up          # PostgreSQL local en Docker (puerto 5433, BD de dev y de e2e)
pnpm db:migrate     # aplica las migraciones
pnpm db:seed:demo   # roles, permisos, admin@dev.com / mod@dev.com / usuario@dev.com y usuarios de ejemplo
```

`pnpm db:seed` carga solo el catálogo de roles y permisos (lo que necesita cualquier entorno). El de demo crea usuarios con contraseña conocida (`SecurePass123!`) y se niega a correr con `NODE_ENV=prod`. `pnpm db:down` para el contenedor sin borrar los datos.

**4. Desarrollo**

```bash
pnpm dev                # corre backend y frontend concurrentemente en paralelo
pnpm dev:backend        # solo backend con Bun (se reinicia al guardar)
pnpm dev:frontend       # solo frontend con Vite (puerto 5173)
pnpm dev:desktop        # app de escritorio nativa (usar COSMOFLOW_API_URL para backend local)
cd mobile && flutter run # app móvil Flutter (Android: http://10.0.2.2:3000, iOS: http://localhost:3000)
```

Si modificas el editor Markdown embebido en móvil, regenera su bundle con `pnpm build:editor-movil`.

**5. Lint y verificación (desde la raíz)**

```bash
pnpm lint               # revisa backend + frontend (Biome)
pnpm lint:fix           # corrige automáticamente
pnpm verify             # verificación completa: ci, check:api, typecheck, tests, knip, arquitectura y build
pnpm lint:mobile        # dart analyze en mobile/
pnpm --filter desktop check  # cargo fmt, clippy (-D warnings) y tests en desktop/
```

---

## Docker

Pensado para desplegar en **Dokploy** como servicio *Docker Compose* (`docker-compose.yml`):

1. Crea la BD PostgreSQL como servicio de Dokploy y copia su *Internal Connection URL*.
2. En la pestaña *Environment* define `DATABASE_URL`, `JWT_SECRET` y `APP_URL` (ver `.env.example` y `backend/.env.example`).
3. Asigna un dominio al servicio `app`, puerto `3000`.

Un solo contenedor sirve la API (`/api`), la documentación (`/docs`), el servidor MCP (`/mcp`) y el frontend compilado, así que basta un dominio. En cada deploy el servicio `migrate` aplica las migraciones pendientes (`prisma migrate deploy`, nunca borra datos) antes de arrancar `app`. La imagen rechaza el `JWT_SECRET` de ejemplo.

En local: `cp .env.example .env`, `docker network create dokploy-network` (la primera vez; en Dokploy ya existe) y `docker compose up --build` (necesita una BD accesible desde el contenedor). Para desarrollo usa `pnpm db:up` + `pnpm dev`.

---

## Producción y releases

```bash
pnpm --filter backend start   # ejecuta src/index.ts con Bun (sin paso de build)
pnpm build:frontend           # compila frontend/dist
pnpm build:desktop            # compila y empaqueta desktop/dist/ (AppImage, .dmg o .zip/.exe)
```

> Bun ejecuta `.ts` directamente; no hay paso de build para el backend.

Todo el monorepo comparte una sola versión SemVer (`pnpm version:bump X.Y.Z`). Consulta la política de releases, Google Play, escalado y respaldos en:

- [docs/actualizaciones.md](docs/actualizaciones.md) y [CHANGELOG.md](CHANGELOG.md)
- [docs/google-play.md](docs/google-play.md)
- [docs/escalado.md](docs/escalado.md)
- [docs/respaldos.md](docs/respaldos.md)

---

## Testing

```bash
pnpm test:backend                          # tests unitarios del backend (Bun)
pnpm --filter backend test:watch           # watch mode
pnpm --filter backend test:coverage        # con coverage
pnpm --filter backend exec bun test src/modules/auth   # módulo específico
pnpm test:frontend                         # tests del frontend (Vitest)
pnpm test:e2e                              # e2e del backend contra Postgres real (DATABASE_URL_TEST)
pnpm test:e2e:web                          # e2e de navegador del frontend (Playwright)
pnpm test:mobile                           # tests de Flutter (mobile/)
pnpm --filter desktop check                # fmt, clippy y tests de Rust (desktop/)
```
