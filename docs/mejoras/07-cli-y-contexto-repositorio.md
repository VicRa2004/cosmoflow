# 07 — CLI oficial (`cf`) y archivo `.cosmoflow.json` por repositorio

- **Pilar:** DX + AX
- **Ola sugerida:** 2 (Diferenciadores clave)
- **Impacto / Esfuerzo:** Muy alto / Medio
- **Dependencias:** [02 — Concurrencia, errores y API](02-concurrencia-errores-y-api.md) (códigos de error, filtros, idempotencia), [03 — Gobernanza y seguridad](03-gobernanza-y-seguridad-agentes.md) (tokens acotados y trazabilidad) y, idealmente, [06 — Integración Git y claves](06-integracion-git-y-claves-proyecto.md) (para usar `COSMO-142`).
- **Tareas en Cosmoflow:** `#567`.

## Objetivo y por qué importa

Los desarrolladores y los agentes de código con terminal (Claude Code, Codex, OpenCode, Antigravity) viven en el repositorio. Hacerlos cambiar al navegador o buscar IDs numéricos en cada sesión agrega fricción constante.

Una **CLI rápida (`cf` / `cosmoflow`)** combinada con un archivo **`.cosmoflow.json`** en la raíz del repo elimina esa fricción:

- El repo declara a qué organización/proyecto pertenece y qué notas de arquitectura son su contexto base.
- Los comandos devuelven `--json` determinista para composición con scripts y agentes.
- Permite sincronizar documentación Markdown del repo ↔ notas del proyecto y publicar releases desde CI en una sola línea.

## Estado actual en Cosmoflow

- Cosmoflow ya cuenta con API REST documentada con OpenAPI (`/openapi.json`), tokens personales (`TokenPersonal`), módulo `release` con artefactos y un cliente nativo en Rust (`desktop/`) que ya usa `ureq`, `keyring` y modelos tipados del backend.
- No existe CLI oficial ni convención de configuración local por repositorio.
- En CI (`.github/workflows/desktop.yml`, `mobile.yml`), los artefactos se publican como GitHub Releases; subirlos a Cosmoflow (`release`) requiere llamadas `curl` manuales.

## Propuesta de mejora

### 1. Tecnología y empaquetado de la CLI

Evaluar dos opciones antes de implementar:

- **Opción A — Rust (workspace Cargo junto a `desktop/` o crate dedicado `cli/`):**
  - Ventaja: binario único instantáneo sin runtime externo (ideal para CI y dev local), reutiliza `keyring`, `ureq` y patrones de sesión/DTOs de `desktop/` (`desktop/src/api.rs`, `desktop/src/modelos.rs`).
- **Opción B — TypeScript / Bun:**
  - Ventaja: reutiliza directamente el contrato OpenAPI (`schema.gen.ts`) y la lógica de esquemas Zod del monorepo. Contras: requiere Bun instalado o compilar binarios pesados con `bun build --compile`.

### 2. Archivo `.cosmoflow.json` en la raíz del repositorio

```json
{
  "apiUrl": "https://cosmoflow.saasil.mx/api",
  "organizacionId": 1,
  "proyectoId": 4,
  "proyectoClave": "COSMO",
  "notas": {
    "directorioLocal": "docs/arquitectura",
    "carpetaRemotaId": 12,
    "notasContextoIds": [45, 51]
  },
  "ramaPorDefecto": {
    "prefijo": "feat",
    "base": "main"
  }
}
```

- La CLI busca `.cosmoflow.json` subiendo por el árbol de directorios (como `.git`).
- Autenticación mediante `COSMOFLOW_TOKEN` (en CI / agentes) o llavero del sistema (`cf auth login`, reutilizando `keyring` en local).
- Nunca guardar tokens en `.cosmoflow.json`.

### 3. Comandos principales (todos con `--json`, `--quiet` e `Idempotency-Key` en escrituras)

- **Configuración y sesión:**
  - `cf auth login` / `cf auth status` / `cf auth logout`.
  - `cf init`: asistente interactivo que selecciona organización y proyecto y crea `.cosmoflow.json`.
- **Tareas:**
  - `cf task list [--ready] [--mine] [--estado ...] [--json]` (usa `bloqueada=false`, `sinAsignar`, `incluirContenido=false`).
  - `cf task show COSMO-142 [--json]`.
  - `cf task create --title "..." [--prioridad alta] [--tag ...]` (resuelve `proyectoId` desde `.cosmoflow.json`).
  - `cf task start COSMO-142 [--checkout]`: ejecuta `claim` (o pasa a `en_progreso`) y, con `--checkout`, crea/cambia a la rama Git `feat/COSMO-142-slug`.
  - `cf task comment COSMO-142 "Texto o - para stdin"`.
  - `cf task done COSMO-142` (respeta `en_revision` si el token o proyecto lo exige).
- **Contexto para agentes:**
  - `cf context [--format md|json]`: imprime resumen del proyecto, tareas activas/asignadas y las notas definidas en `notasContextoIds` (ideal para inyectar en prompts o sesiones de agentes).
  - Complementar en el servidor MCP con el recurso `cosmoflow://proyecto/{id}/contexto`.
- **Notas (sincronización bidireccional Markdown):**
  - `cf notes pull`: descarga notas del proyecto (o de `carpetaRemotaId`) a `directorioLocal` con frontmatter mínimo (`id`, `version`, `updatedAt`).
  - `cf notes push [--dry-run]`: detecta cambios locales, sube usando `version` / `If-Match` (documento `02`) y avisa si hay conflictos `409` sin pisar cambios remotos.
- **Releases desde CI:**
  - `cf release publish v0.19.0 --title "..." --notes-file CHANGELOG_SECTION.md --artifact dist/*.AppImage --plataforma linux`.
- **Tickets (opcional):**
  - `cf ticket list --estado abierto` / `cf ticket show #123`.

## Decisiones tomadas (2026-12-27)

- **Stack elegido:** **TypeScript / Bun** (reutiliza directamente `schema.gen.ts` y esquemas Zod del monorepo; dependencias gestionadas con `pnpm` desde la raíz).
- **Nombre del binario:** **`cflow`** (evita colisiones con `cf` de Cloud Foundry CLI).
- **Sincronización de notas (`cflow notes pull/push`):** usar un **manifiesto separado (`.cosmoflow-sync.json`)** para no modificar el frontmatter de archivos del repo (`docs/decisions/*.md`, `README.md`), y **excluir explícitamente notas cifradas (`Nota.sobre != null`)** del sync.

## Preguntas abiertas para indagar

- ¿Debemos publicar la CLI dentro del mismo Release GitHub de Cosmoflow (en `.github/workflows/`), igual que `desktop/`, o también como paquete instalable vía `pnpm`/`npm`?
- ¿Cómo detectar automáticamente desde `cflow task start` si el usuario quiere crear un *git worktree* (`--worktree`) para agentes trabajando en paralelo?

## Tareas candidatas para Cosmoflow

- [ ] Decidir stack (`Rust` vs. `Bun`) y nombre del binario (`cflow` / `cosmoflow` / `cf`) mediante un breve ADR o nota técnica
- [ ] Definir el schema JSON de `.cosmoflow.json` (con validación y mensajes claros)
- [ ] Implementar autenticación (`COSMOFLOW_TOKEN` + `keyring`) y cliente HTTP con manejo de `codigo` de error e `Idempotency-Key`
- [ ] Implementar `init`, `task list/show/create/start --checkout/comment/done` con salida `--json`
- [ ] Implementar `release publish` con subida de artefactos multipart y probarlo en `.github/workflows/`
- [ ] Implementar `context` en la CLI y el recurso MCP `cosmoflow://proyecto/{id}/contexto`
- [ ] Diseñar e implementar `notes pull` / `notes push` con detección de conflictos `409` y modo `--dry-run`
- [ ] Añadir empaquetado/releases multiplataforma (Linux, macOS, Windows) y documentación de uso para desarrolladores y agentes
