# Política de actualizaciones, versionado y changelog

Este documento define cómo se nombran, separan, publican y documentan las versiones de **Cosmoflow** en todo el monorepo (web/API, móvil Android y cliente nativo de escritorio).

## 1. Cómo nombrar las versiones

Cosmoflow usa **una única versión SemVer** (`MAJOR.MINOR.PATCH`) compartida por backend, frontend, mobile y desktop. El script `pnpm version:bump X.Y.Z` (`scripts/version-bump.ts`) la sincroniza en:

- `package.json` (raíz), `backend/package.json` y `frontend/package.json`
- `mobile/pubspec.yaml` (`X.Y.Z+1`; en CI `--build-number` usa `github.run_number` para que `versionCode` crezca siempre en Google Play)
- `desktop/Cargo.toml` y `desktop/Cargo.lock`

### Criterios de incremento

| Segmento | Cuándo subirlo | Ejemplos en Cosmoflow |
| --- | --- | --- |
| **`MAJOR`** (`X.0.0`) | Cambios incompatibles en la API pública, contratos de clientes o hitos mayores de producto (a partir de `1.0.0`). Mientras el proyecto esté en `0.y.z`, los cambios grandes suben `MINOR`. | Salida oficial `1.0.0`, cambio de formato incompatible en rutas o tokens. |
| **`MINOR`** (`0.Y.0`) | Nuevas funcionalidades retrocompatibles en web, API, móvil o escritorio, o cambios visibles de interfaz/flujo. | Nuevas vistas de proyecto/organización, soporte offline, adjuntos en escritorio. |
| **`PATCH`** (`0.Y.Z`) | Correcciones de errores, parches de seguridad o ajustes menores sin nuevas capacidades. | Corrección de filtros en Pendientes, parches de dependencias, fixes de diseño móvil. |

### Pre-releases (opcional)

Cuando se necesite validar una versión previa antes del corte estable, usar sufijos SemVer (`0.19.0-rc.1`, `0.19.0-beta.1`) solo en tags de prueba, evitando publicarlos como release final estable.

## 2. Cómo separar las versiones (ramas, tags y entornos)

| Elemento | Función | Regla |
| --- | --- | --- |
| **Ramas de trabajo** (`feat/*`, `fix/*`, `docs/*`, `hotfix/*`) | Desarrollo diario de cada tarea o corrección. | Nacen desde `main` actualizado y entran únicamente mediante Pull Request con `ci.yml` en verde. |
| **Rama `main`** | Fuente de verdad desplegable a **producción web** (Dokploy). | Siempre estable y verificada (`pnpm verify` + E2E). Cada merge a `main` puede desplegarse automáticamente en el contenedor `app` tras ejecutar `prisma migrate deploy`. |
| **Tags `vX.Y.Z`** | Cortes inmutables de versión para clientes instalables y notas de lanzamiento. | Deben coincidir exactamente con `package.json`, `pubspec.yaml` y `desktop/Cargo.toml`. Disparan `mobile.yml` (APK + AAB + Release de GitHub) y `desktop.yml` (instaladores Linux/macOS/Windows adjuntos al Release). |
| **Entornos** | Local (`docker-compose.dev.yml`), Testing/CI (PostgreSQL efímero) y Producción (Dokploy). | Las migraciones de Prisma deben ser siempre **hacia adelante** y compatibles con la versión en ejecución durante la ventana de despliegue. |

## 3. Cómo y cuándo crear una versión nueva

### Cuándo cortar un release

1. **Por lote funcional:** al cerrar un conjunto coherente de PRs en `main` listos para usuarios de web, móvil y escritorio.
2. **Por corrección urgente (`PATCH`):** tras fusionar un fix crítico o parche de seguridad que requiera nuevo APK/AAB o instalador de escritorio.
3. **Antes de publicar en tiendas:** cualquier subida a Google Play (`.aab`) o distribución de instaladores de escritorio debe corresponder a un tag `vX.Y.Z` limpio.

### Checklist de publicación

1. Sincronizar `main` y confirmar el árbol limpio:
   ```bash
   git checkout main && git pull --ff-only
   ```
2. Ejecutar la verificación completa del monorepo:
   ```bash
   pnpm verify
   ```
   (Si hay cambios en `mobile/` o `desktop/`, confirmar que los workflows de CI pasaron en el último merge.)
3. Mover los cambios de `[Unreleased]` en `CHANGELOG.md` a una nueva sección `[X.Y.Z] - AAAA-MM-DD` y actualizar los enlaces de comparación al pie del archivo.
4. Actualizar la versión en todo el monorepo:
   ```bash
   pnpm version:bump X.Y.Z
   ```
5. Crear commit y tag anotado/ligero y publicar:
   ```bash
   git commit -am "chore: versión X.Y.Z"
   git tag vX.Y.Z
   git push && git push --tags
   ```
6. Verificar en GitHub Actions que `APK Android` (`mobile.yml`) y `Desktop` (`desktop.yml`) generen los artefactos y el Release `vX.Y.Z` sin errores.

## 4. Cómo crear y mantener el changelog

El historial de cambios vive en [`CHANGELOG.md`](../CHANGELOG.md) en la raíz del repositorio y sigue [Keep a Changelog 1.1.0](https://keepachangelog.com/es-ES/1.1.0/).

### Reglas de mantenimiento

- **Sección `[Unreleased]` permanente:** cada PR que aporte valor visible al usuario (nueva función, mejora de UX, corrección o cambio de seguridad) añade una línea breve bajo `[Unreleased]` en el mismo PR o antes del corte de versión.
- **Categorías estándar (en español):**
  - `Añadido`: nuevas funcionalidades.
  - `Cambiado`: cambios en funcionalidades existentes o interfaz.
  - `Corregido`: corrección de errores.
  - `Eliminado`: funciones o endpoints retirados.
  - `Seguridad`: parches de vulnerabilidades o cambios de permisos/autenticación.
- **Tono orientado al usuario/equipo:** redactar el impacto real («Pestaña "Todas" en Pendientes», «Vista previa de archivos adjuntos»), no repetir mensajes técnicos de commit ni listar refactors internos o ajustes de CI que no cambian el comportamiento observable.
- **Mapeo desde Conventional Commits:**
  - `feat:` → `Añadido` (o `Cambiado` si modifica comportamiento existente)
  - `fix:` → `Corregido`
  - `security` / permisos / dependencias críticas → `Seguridad`
  - `refactor:`, `chore:`, `test:`, `style:` → solo se documentan si afectan al usuario u operación.
