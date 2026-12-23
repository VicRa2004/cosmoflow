# Reglas del Monorepo (Cosmoflow)

Monorepo con `backend/`, `frontend/`, `mobile/` (Flutter) y `desktop/` (Rust + GPUI, nativo). Sin `apps/` ni `packages/`.

## Stack

- **Gestor del monorepo e instalación:** pnpm (v12+). El `pnpm-lock.yaml` de la raíz es la única fuente de verdad.
- **Backend:** Bun + Hono + Prisma 7 + PostgreSQL. Se **ejecuta** con Bun, ver `backend/AGENTS.md`.
- **Frontend:** Vite + React 19 + TypeScript + TanStack Suite (Query, Router, Form) + Tailwind CSS v4. Se ejecuta con Vite en dev (`pnpm dev:frontend`), ver `frontend/AGENTS.md`.
- **Linter/formatter:** Biome en la raíz (`biome.json`). Sin configs locales.
- **Idioma de respuesta:** Español

## Dependencias

- Todo se instala con pnpm desde la raíz y con versión exacta (`-E` / `--save-exact`):
  ```bash
  pnpm add -E <paquete> --filter backend
  pnpm add -E -D <paquete> --filter backend
  pnpm add -E <paquete> --filter frontend
  pnpm add -E -D <paquete> --filter frontend
  ```
- **Prohibido** `bun install`, `bun add`, `npm install` o `yarn`. Generan lockfiles duplicados.
- Antes de instalar, revisar `backend/package.json` o `frontend/package.json` para confirmar si ya existe.
- **Prisma pinnado a v7** (`prisma`, `@prisma/client`, `@prisma/adapter-pg` en `7.x`). Nunca subir a v8. Las demás dependencias van en su versión más reciente.

## Comandos (desde la raíz)

```bash
pnpm install            # instala todo el monorepo
pnpm lint               # biome check ./backend ./frontend (solo lectura)
pnpm lint:fix           # corrige formato y reglas seguras
pnpm lint:unsafe        # incluye fixes inseguros (revisar el diff)
pnpm format             # solo revisa formato
pnpm format:fix         # aplica formato
pnpm ci                 # chequeo tipo CI (falla si hay desvíos)
pnpm verify             # verificación completa: ci + check:api + typecheck + tests + knip + arquitectura + build (el CI añade migraciones, e2e y Docker)
pnpm dev                # corre frontend y backend concurrentemente en paralelo
pnpm dev:backend        # corre el backend con Bun (se reinicia al guardar; `--watch`, no `--hot`: el WASM de Prisma se corrompe al recargar en caliente)
pnpm dev:frontend       # corre el frontend con Vite (puerto 5173)
pnpm build:frontend     # compila el frontend para producción
pnpm dev:desktop        # app de escritorio nativa (GPUI) contra producción; `COSMOFLOW_API_URL` para otro backend
pnpm build:desktop      # binario release de escritorio de la plataforma actual
pnpm build:editor-movil # empaqueta el editor Crepe para el WebView de mobile (mobile/assets/editor/); commitear el resultado
pnpm test:backend       # tests del backend con Bun
pnpm test:frontend      # tests del frontend con Vitest
pnpm test:e2e           # e2e del backend contra Postgres real (DATABASE_URL_TEST, se resetea)
pnpm typecheck          # tsc --noEmit en backend y frontend
pnpm gen:module <nombre> # módulo CRUD completo: backend + gen:api + frontend (ver skill crear-modulo)
pnpm gen:module:web <nombre> # solo el frontend de un módulo backend ya existente (tras gen:api)
pnpm gen:api            # regenera frontend/src/core/api/schema.gen.ts desde el OpenAPI del backend
pnpm check:api          # gen:api + falla si schema.gen.ts no estaba al día
pnpm knip               # archivos, exports y dependencias sin uso (knip.json)
pnpm check:architecture # reglas de capas/módulos del backend (dependency-cruiser)
pnpm db:generate        # prisma generate (backend)
pnpm db:push            # prisma db push (backend)
pnpm db:migrate         # prisma migrate dev (backend)
pnpm db:up / db:down    # PostgreSQL de desarrollo en Docker (docker-compose.dev.yml, puerto 5433)
pnpm db:seed            # catálogo de roles y permisos (seguro en cualquier entorno)
pnpm db:seed:demo       # catálogo + usuarios de prueba y de ejemplo (solo desarrollo)
pnpm init:project       # renombra el template (cosmoflow) a un proyecto nuevo; idempotente
pnpm version:bump X.Y.Z # sube la versión en package.json (raíz, backend, frontend) y mobile/pubspec.yaml
```

Bun solo ejecuta el backend: `dev`, `test`, `start`, `scripts/*`, `prisma.seed`. Nunca instala.

- **Inicio de tarea:** antes de empezar cualquier cambio, hacer `git pull` (o sincronizar la rama con `origin/main` mediante `git fetch origin` y rebase/pull) para evitar conflictos de fusión y no arrastrar commits ya fusionados.
- **Cierre de tarea:** `pnpm verify` (debe pasar). El CI ejecuta además `prisma migrate deploy`, `pnpm test:e2e` (Postgres real) y el build de la imagen Docker con smoke test de `/health`.

## Versiones y releases

Una sola versión SemVer para todo el monorepo, empezando en `0.0.1`. Vive en `package.json` (raíz, `backend/`, `frontend/`), `mobile/pubspec.yaml` (`X.Y.Z+1`) y `desktop/Cargo.toml`; la web la muestra en el menú de usuario y la app en Perfil.

Para publicar: `pnpm version:bump X.Y.Z` (actualiza todos), commit, y `git tag vX.Y.Z && git push --tags`. El workflow `APK Android` (`.github/workflows/mobile.yml`) comprueba que tag y archivos coinciden, compila el APK y lo adjunta a un Release de GitHub. También se puede lanzar a mano desde Actions (deja el APK como artefacto). Además genera el `.aab` para Google Play: proceso y requisitos en [docs/google-play.md](docs/google-play.md).

La política completa de versionado, ramas/tags y mantenimiento del historial de cambios está en [docs/actualizaciones.md](docs/actualizaciones.md) y [CHANGELOG.md](CHANGELOG.md).

## Idioma del código

El código se escribe en **español** para que lo lea cualquiera del equipo; solo lo estándar o técnico queda en inglés.

- **Español:** dominio y negocio. Clases, tipos, variables, constantes, archivos, métodos y propiedades (`Usuario`, `Permiso`, `nombre`, `recurso`, `accion`, `buscarPorId`, `ejecutar`), tablas y columnas (`usuario`, `usr_nombre`), rutas y campos de la API (`/api/usuarios`, `{ datos, pagina, totalElementos, totalPaginas }`), permisos (`usuarios:leer`) y mensajes de error/UI.
- **Inglés (estándar):** sufijos de patrón (`CrearUsuarioUseCase`, `UsuarioRepository`, `UsuarioController`, `UsuarioDto`, `UsuarioMapper`, `…Router`, `…Middleware`, `…Error`, `…Event`), carpetas de capas (`domain`, `application`, `infrastructure`, `useCases`…), núcleo técnico (`Entity`, `ValueObject`, `EventBus`, `BaseController`, `DependencyContainer`, `AppModule`), prefijos de booleanos (`isActivo`), y términos sin traducción natural: `email`, `password`, `token`, `refreshToken`, `login`/`logout`, `id`, `roles`, `createdAt`/`updatedAt`, `dashboard`, primitivas de UI (`Button`, `Card`) y `use…` de React.
- Verbos de CRUD: `crear`, `obtenerTodos`/`obtenerUno`, `actualizar`, `eliminar`; repositorios `buscar`, `buscarPorId`, `buscarPorEmail`. `pnpm gen:module` ya genera con esta convención.

## Skills y docs para IA

- `AGENTS.md` es la guía real; cada `CLAUDE.md` contiene solo `@AGENTS.md`.
- Skills por paquete en `<paquete>/.agents/skills/` (`backend/`, `frontend/`) y transversales en `.agents/skills/`. Claude Code las lee vía symlinks en `.claude/skills/`: ejecutar `link-skills` desde la raíz tras instalar o eliminar una skill. `skills-lock.json` registra su origen.

## Decisiones de arquitectura (ADRs)

El porqué de las reglas no negociables está en `docs/decisions/`. Leer el ADR antes de proponer cambiarlas; cambiar una decisión = ADR nuevo que reemplace al anterior.

- [0001 — Prisma fijado a v7](docs/decisions/0001-prisma-7-fijado.md)
- [0002 — Arquitectura hexagonal con TSyringe](docs/decisions/0002-tsyringe-y-hexagonal.md) (la parte de TSyringe la reemplaza 0006)
- [0003 — pnpm instala, Bun ejecuta](docs/decisions/0003-pnpm-instala-bun-ejecuta.md)
- [0004 — Un solo contenedor en Dokploy](docs/decisions/0004-un-solo-contenedor-dokploy.md)
- [0005 — Zustand solo para la sesión](docs/decisions/0005-zustand-solo-sesion.md)
- [0006 — Contenedor propio en lugar de TSyringe](docs/decisions/0006-contenedor-propio.md)
- [0007 — Chats dentro de organizaciones, equipos y proyectos](docs/decisions/0007-chats-de-organizacion.md)
- [0008 — Notas cifradas en el navegador](docs/decisions/0008-notas-cifradas.md)
- [0009 — Clientes de soporte: miembros que cuentan como ajenos](docs/decisions/0009-clientes-de-soporte.md)

## Estructura

```text
biome.json / package.json / pnpm-workspace.yaml  # raíz: lint + workspaces
backend/   # Hono + Bun + Prisma (arquitectura hexagonal)
frontend/  # Vite + React + TanStack Suite + Tailwind v4 (modular y core)
mobile/    # Flutter (Android/iOS)
desktop/   # Rust + GPUI (gpui-kit): cliente nativo que habla con la API
```

- `backend/` tiene sus reglas propias en `backend/AGENTS.md`. Leerlo antes de tocar `backend/`.
- `frontend/` tiene sus reglas propias en `frontend/AGENTS.md`. Leerlo antes de tocar `frontend/`.
- `desktop/` tiene sus reglas propias en `desktop/AGENTS.md`. Leerlo antes de tocar `desktop/`.
- Docker vive en la raíz y está pensado para Dokploy: un único servicio `app` (backend que también sirve `frontend/dist`, un solo dominio, puerto `3000`). La BD **no** va en el compose: es un servicio aparte de Dokploy y llega por `DATABASE_URL`. El servicio `migrate` ejecuta `prisma migrate deploy` antes de cada arranque de `app`. En desarrollo: `pnpm db:up` (PostgreSQL de `docker-compose.dev.yml`) y `pnpm dev`.
- Variables: `cp backend/.env.example backend/.env`.
- Dependencias: Renovate (`renovate.json`) agrupa y fija versiones exactas; Prisma no pasa de `7.x` (ADR 0001).
- El template asume una sola réplica. Qué cambiar para pasar a N: [docs/escalado.md](docs/escalado.md).
- Respaldos (BD, volúmenes y VPS) los hace Dokploy en la nube; cómo restaurar: [docs/respaldos.md](docs/respaldos.md).
