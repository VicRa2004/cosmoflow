# Reglas del Frontend (Cosmoflow)

> Parte del monorepo Cosmoflow. Para reglas generales del monorepo y workspaces ver `../AGENTS.md`.

## Operación en el Monorepo

- **Instalar dependencias:** Siempre desde la raíz con pnpm y versión exacta:

  ```bash
  pnpm add -E <paquete> --filter frontend
  pnpm add -E -D <paquete> --filter frontend
  ```
- **Prohibido:** `bun install`, `bun add`, `npm install` o `yarn`. El lockfile `pnpm-lock.yaml` de la raíz es la única fuente de verdad.
- **Antes de instalar:** Revisar `frontend/package.json` para verificar si el paquete o una alternativa nativa ya existe.
- **Lint & Formato:** Biome se ejecuta desde la raíz: `pnpm lint` / `pnpm lint:fix`. No hay configuración de Biome local.
- **Chequeo de Tipos:** `pnpm --filter frontend exec tsc --noEmit`.
- **Desarrollo:** `pnpm dev:frontend` (Vite en puerto 5173).
- **Compilación de Producción:** `pnpm build:frontend` (genera `frontend/dist`).
- **Contrato con el backend:** los tipos de la API salen de `src/core/api/schema.gen.ts`, generado desde el OpenAPI del backend (nunca editarlo ni duplicar DTOs a mano). Tras cambiar un DTO o un schema del backend, ejecutar `pnpm gen:api` desde la raíz y commitear el resultado; `pnpm verify` falla si está desactualizado.
- **Código sin uso (Knip):** `pnpm knip` desde la raíz (config en `../knip.json`). Detecta archivos, exports y dependencias sin uso o no listadas. Entradas: `src/routes/**` más las que knip detecta solo (`src/main.tsx`, `routeTree.gen.ts`). Ejecutarlo al añadir, mover o eliminar archivos, exports o dependencias.

---

## Stack Tecnológico

- **Build Tool:** Vite 8
- **Framework:** React 19
- **Tipado:** TypeScript 7 (modo estricto, sin `any`)
- **Estilos:** Tailwind CSS v4 con `@tailwindcss/vite`
- **Utilidad de Clases:** `clsx` + `tailwind-merge` (`src/core/utils/cn.ts`)
- **Iconografía:** Lucide React
- **Enrutamiento:** TanStack Router v1 (File-based con `@tanstack/router-plugin`)
- **Gestión de Server State:** TanStack Query v5
- **Formularios & Validación:** TanStack Form v1 + Zod v4
- **Cliente HTTP:** Axios con interceptores JWT y refresco automático de tokens
- **Estado Global:** Zustand con persistencia en `localStorage` (solo para sesión y UI transversal)
- **Notificaciones:** Sonner (Toaster montado en la ruta raíz)

---

## Arquitectura y Organización de Archivos

Separación estricta entre la infraestructura compartida (`core`), las funcionalidades de dominio (`modules`) y el árbol de rutas (`routes`):

```text
frontend/src/
├── core/                           # Base transversal y compartida
│   ├── api/                        # Cliente Axios (client.ts) y tipos generados del OpenAPI (schema.gen.ts)
│   ├── auth/                       # Store de sesión Zustand (store.ts), tipos de usuario y usePermisos (permisos efectivos)
│   ├── components/
│   │   ├── ErrorBoundary.tsx       # Última red para errores fuera de las rutas
│   │   ├── form/                   # useAppForm + campos conectados a TanStack Form
│   │   ├── layout/                 # MainLayout (Sidebar + Navbar), navegacion.ts (menú), MenuUsuario, AuthLayout, SelectorTema y Marca
│   │   └── ui/                     # Primitivas: Button, Input, Select, Checkbox, Card, Badge, Spinner, Avatar,
│   │                               #   Dialog, ConfirmDialog, Table (Tabla + Paginacion), EmptyState, EncabezadoPagina, Pestanas
│   ├── router/                     # QueryClient, instancia del router y pantallas de error/404 (RouteFallbacks)
│   ├── tema.ts                     # Tema claro/oscuro/sistema (data-tema en <html>)
│   └── utils/                      # Utilidades transversales (cn.ts)
│
├── modules/                        # Lógica de dominio modular
│   ├── auth/                       # Módulo de Autenticación
│   │   ├── api/                    # Llamadas a la API de auth (authApi.ts)
│   │   ├── components/             # Formularios (Login, Registro, Recuperar/Restablecer/CambiarPassword, SeguridadCuentaCard, DosPasosCard y CodigoDosPasosForm del login)
│   │   ├── hooks/                  # Mutaciones de cuenta (useCuentaMutation.ts)
│   │   ├── pages/                  # Login, Registro, RecuperarPassword, RestablecerPassword, VerificarEmail
│   │   └── schemas/                # Validaciones Zod (authSchemas.ts)
│   │
│   ├── roles/                      # Roles, permisos y su asignación a usuarios (módulo backend `autorizacion`)
│   │   ├── api/ hooks/ schemas/ utils/
│   │   ├── components/             # RolCard, CrearRolForm, PermisosChecklist, AsignacionUsuarioPanel
│   │   └── pages/                  # RolesPage.tsx
│   │
│   ├── adjuntos/                   # Imágenes y markdown: EditorMarkdown (WYSIWYG tipo Notion con Milkdown Crepe: menú «/», subir y pegar imágenes, `[[` para enlazar notas), ContenidoMarkdown y PaginaLectura (lectura de tareas y notas)
│   ├── notas/                      # Notas personales y de proyecto: explorador de archivos a página completa (BovedaNotas en /notas, carpeta abierta en `?carpetaId=`, migas; PanelCarpetas/ExploradorCarpeta: icono Lucide y color, menú con clic derecho y arrastrar notas y carpetas a una carpeta o miga, o «Mover a…» del menú con MoverDialog), búsqueda con resultados agrupados por carpeta (ResultadosAgrupados), filtros por tag y fechas; importar de Obsidian y descargar .md/.zip (utils/); orden de notas y carpetas (nombre, creación o modificación) en la preferencia `ordenNotas`; /notas/$id abre la nota en el editor (NotaEditorPage) si hay `notas:actualizar` y, si no, en lectura (NotaLecturaPage); al editar se guarda sola tras 1 s sin escribir, con Ctrl+S y antes de salir (NotaForm; al crear, con el botón «Crear»); /notas/$id/editar redirige a /notas/$id; wikilinks `[[…]]` → /notas/enlace (WikilinkPage) y, al pie de cada nota, las que la enlazan (EnlacesEntrantes, `GET /api/notas/{id}/enlaces-entrantes`); las personales se pueden cifrar con contraseña en el navegador (utils/cifrado.ts, NotaCifrada; ADR 0008): su texto nunca va a la caché, la URL ni al API en claro; historial de versiones en las acciones de la nota (HistorialNotaDialog: ver y restaurar; el backend guarda una cada 10 min de edición, hasta 50)
│   ├── tareas/                     # Tareas (selector: personales, asignadas a mí, asignadas por mí, por revisar, organización, equipo o proyecto) y la portada Pendientes (`/dashboard`, PendientesLayout con pestañas «Por hacer», «Por revisar» y «Esperando revisión», cada una su ruta y con TablaPendientes); lectura (TareaLecturaPage), alta y edición a página completa (TareaEditorPage); tablero kanban por estado (`/tareas?vista=tablero`, TableroTareas) y calendario mensual con todo lo que el usuario ve (CalendarioPage; en móvil, agenda con los días que tienen tareas; `GET /api/tareas/calendario`)
│   ├── conexiones/                 # Conector MCP: guía para conectar asistentes (Claude, ChatGPT, OpenCode…) en el perfil (ConectarAsistenteCard), pantalla de permiso OAuth (AutorizarConexionPage) y URL iCalendar de los pendientes (CalendarioCard, `/api/calendario`)
│   ├── configuracion/              # /configuracion: preferencias de interfaz guardadas en la cuenta (Query; `aplicarPreferencias` las pone como `data-*` en <html> y guarda copia local para pintar sin parpadeo)
│   ├── plantillas/                 # Plantillas de tareas personales (/plantillas) y de organización (pestaña «Plantillas», `plantillas:gestionar`; editar con EditarPlantillaDialog): «Guardar como plantilla» en la lectura de una tarea y «Desde plantilla» en /tareas/nueva (`?plantillaId=`, rellena TareaForm al montarlo)
│   ├── metricas/                   # Métricas de tareas (`GET /api/tareas/metricas`): «Mis métricas» en /metricas y la sección «Métricas» de la organización (filtros de periodo, proyecto, equipo y persona); PanelMetricas con entregas, personas, tiempos y salud; gráficos sin librería (Graficos.tsx: barras y heatmap)
│   ├── busqueda/                   # Búsqueda global (`GET /api/busqueda`): sus resultados salen en la paleta Ctrl+K (core/components/layout/PaletaComandos)
│   ├── tags/                       # Tags personales; SelectorTags, TagsBadges y useTagsDisponibles los usan tareas y notas
│   ├── papelera/                   # /papelera: tareas y notas borradas que el usuario aún vería; restaurar o borrar del todo (el backend las purga a los 30 días)
│   │
│   └── usuarios/                      # Módulo de Usuarios
│       ├── api/                    # Llamadas a la API de usuarios (usuariosApi.ts)
│       ├── components/             # Tablas y tarjetas (UsuariosTable.tsx, PerfilUsuarioCard.tsx)
│       ├── hooks/                  # Custom hooks de TanStack Query (useUsuariosQuery.ts)
│       └── pages/                  # Vistas del módulo (UsuariosPage.tsx y PerfilLayout.tsx: pestañas del perfil)
│
├── routes/                         # Enrutamiento tipado basado en archivos (TanStack Router)
│   ├── __root.tsx                  # Raíz con Toaster de Sonner y Outlet
│   ├── index.tsx                   # Redirección inteligente
│   ├── login.tsx                   # Ruta pública de login (?error=google)
│   ├── login_.google.tsx           # Vuelta del login con Google → sesión → /dashboard
│   ├── registro.tsx                # Ruta pública de registro
│   ├── recuperar-password.tsx      # Pide el enlace de recuperación
│   ├── restablecer-password.tsx    # ?token= del correo → nueva contraseña
│   ├── verificar-email.tsx         # ?token= del correo → verifica el email
│   ├── _authenticated.tsx          # Layout protegido: guardián de sesión
│   └── _authenticated/             # Rutas hijas protegidas
│       ├── dashboard.tsx           # Vista /dashboard (Pendientes): pestañas por hacer (RN-43), por revisar y esperando revisión (dashboard/)
│       ├── usuarios.tsx               # Vista /usuarios
│       ├── roles.tsx               # Vista /roles
│       ├── notas/                  # /notas (explorador), /notas/nueva, /notas/$id (editor o lectura) y /notas/$id/editar (redirige)
│       ├── tareas/                 # /tareas (index), /tareas/nueva, /tareas/$id (lectura) y /tareas/$id/editar
│       ├── autorizar-conexion.tsx  # Permiso OAuth del conector MCP
│       ├── calendario.tsx          # Vista /calendario (tareas personales y compartidas por día)
│       ├── tags.tsx                # Vista /tags (tags personales)
│       ├── papelera.tsx            # Vista /papelera
│       ├── configuracion.tsx       # Vista /configuracion (enlace en MenuUsuario)
│       └── perfil/                 # /perfil (layout con pestañas): general, notificaciones, seguridad y conexiones
│
├── routeTree.gen.ts                # Árbol de rutas generado automáticamente por TanStack Router
├── index.css                       # Directivas y tema base de Tailwind CSS v4
└── main.tsx                        # Punto de entrada de la aplicación React
```

### Cómo quitar un módulo

Parte frontend de la checklist de `backend/AGENTS.md` ("Cómo quitar un módulo"):

1. Borrar `src/modules/<nombre>/`.
2. Borrar sus rutas en `src/routes/` (`routeTree.gen.ts` se regenera solo en `dev`/`build`).
3. Quitar sus enlaces de navegación en `src/core/components/layout/navegacion.ts`.
4. `pnpm gen:api` desde la raíz (el backend ya no expone sus endpoints) y `pnpm verify`.

---

## Skills

Viven en `frontend/.agents/skills/` (TanStack Query/Router/Form/Table, Tailwind v4, diseño y guías web, y las propias `disenar-paginas` —una página o secciones con pestañas— y `disenar-formularios` —modal, página o varios pasos—). Las transversales (`code-design-and-structure`, `optimal-test-design`, `typescript-advanced-types`) están en la raíz.

---

## Reglas de Desarrollo en Frontend

### 1. Separación Estricta de Responsabilidades

- **Vistas / Páginas (`pages/`):** Solo componen layout y componentes. Prohibido ejecutar peticiones `axios` o `fetch` directamente dentro de las páginas o componentes visuales.
- **Server State (`hooks/`):** Toda interacción de lectura o mutación hacia el backend debe vivir en un custom hook de TanStack Query (`use<Feature>Query.ts`, `use<Feature>Mutation.ts`).
- **Formularios (`components/`):** Utilizan TanStack Form con validación de Zod en componentes específicos (`<Feature>Form.tsx`).
- **Estado Global (`core/auth/`):** Zustand se utiliza **únicamente** para el estado de autenticación/sesión y preferencias de interfaz transversales. **Prohibido replicar datos del servidor en Zustand**.

### 2. Diseño Preventivo y Límite de Tamaño de Archivos

- Mantener los archivos bajo las **250-300 líneas de código**.
- Si un componente crece, aplicar división preventiva:
  - Extraer componentes de presentación a archivos separados.
  - Extraer hooks de lógica de datos.
  - Extraer esquemas Zod a la carpeta `schemas/`.
  - Reutilizar primitivas de `core/components/ui/`.

### 3. Manejo Defensivo de Errores

- **Validación con Zod:** Todo formulario y entrada de datos debe validarse con esquemas Zod antes de ser enviada al backend.
- **Tipado Estricto:** Prohibido el uso de `any`. Usar `unknown`, interfaces explícitas y guards de tipo.
- **Notificaciones al Usuario:** Usar `sonner` (`toast.error(...)`, `toast.success(...)`) para retroalimentación clara y no intrusiva.
- **Interceptores de Axios:** El refresco del token de acceso vía refresh token vive de forma transparente en `core/api/client.ts` y es de una sola petición en vuelo (el backend rota el refresh token; reenviarlo en paralelo revoca la sesión). Si la renovación falla, se limpia la sesión y se redirige a `/login`.

### 4. Estilos y Componentes de UI

- Usar Tailwind CSS v4 y la utilidad `cn(...)` para combinar clases condicionales.
- No crear estilos CSS tradicionales en hojas externas salvo reglas globales indispensables en `index.css`.
- Los componentes de `core/components/ui/` deben ser accesibles, recibir `className` opcional y propagar props nativas de HTML de forma segura.
- **Sistema de diseño:** ver `DESIGN.md` (tokens, tipografía, componentes y reglas). Paleta «Noche índigo»: Inter variable, neutros con tinte azul, un solo acento índigo, filetes de 1px en lugar de sombras (solo `shadow-flotante` en menús y diálogos), radios `rounded-md` (controles) y `rounded-lg` (tarjetas), controles de 36px (`h-9`).
- **Colores neutros = tokens semánticos** (definidos en `index.css`, cambian con el tema): `bg-fondo` (página), `bg-lateral` (sidebar y panel de acceso, azul noche en los dos temas, con su tinta propia `text-lateral-tinta|suave|tenue` y `text-lateral-acento`), `bg-superficie` (tarjetas, inputs), `bg-elevada` (hover, ítem activo, chips), `border-borde` / `border-borde-fuerte`, `text-tinta` (títulos, texto principal), `text-tinta-suave` (etiquetas), `text-tinta-tenue` (ayuda, metadatos). **Prohibido `zinc-*`/`slate-*`, `text-white` o `bg-black` para neutros**: no se verían en tema claro. `text-white` solo sobre fondos de acento sólidos (`bg-indigo-600`).
- **Acentos** (`indigo`, `rose`, `amber`, `emerald`) se escriben pensando en el tema oscuro (texto `-300/-400`, fondos `-950/x`); en claro `index.css` invierte esos tonos para mantener el contraste. Si usas otro tono o color, compruébalo en los dos temas.
- **Tema:** `data-tema="claro|oscuro"` en `<html>`. El script de `index.html` lo pone antes de pintar y `core/tema.ts` (`useTema`, `cambiarTema`) lo cambia y lo guarda; «sistema» sigue a `prefers-color-scheme`. La variante `dark:` de Tailwind responde a ese atributo.
- **Primitivas en vez de HTML suelto:** `Dialog` (`<dialog>` nativo: foco, Esc y fondo inerte) y `ConfirmDialog` en lugar de `window.confirm`; `Tabla` recibe una lista o directamente la página del backend (`{ datos, pagina, totalPaginas, totalElementos }`) y muestra carga, error, vacío (`EmptyState`) y `Paginacion`; `Select` y `Checkbox` nativos con etiqueta y error.
- **Acciones de fila y borrados:** las acciones de una fila van en `AccionesFila` (de `Table.tsx`; aparecen con hover/foco, siempre en táctil). Todo botón que inicia un borrado usa `variant="dangerGhost"`; `danger` (rose sólido) solo confirma en `ConfirmDialog`.

### 5. Layout, navegación y permisos

- **Shell:** `MainLayout` = `Sidebar` (`fixed`, no se desplaza con la página; colapsable a iconos en escritorio, se recuerda en `localStorage`; cajón `<dialog>` en móvil) + `Navbar` (migas grupo › sección, `SelectorTema` y `MenuUsuario` con perfil y cerrar sesión, un `popover` nativo).
- **Menú:** un módulo nuevo añade su enlace en `core/components/layout/navegacion.ts` (grupo, ruta, icono Lucide y `permiso` `recurso:leer`). Los grupos sin enlaces visibles no se muestran.
- **Ocultar lo que no se puede usar:** `const { puede } = usePermisos()` (`core/auth/usePermisos.ts`, lee `GET /api/permisos/mios`) y `{puede("tareas:crear") && <Button …/>}`. Mientras carga responde `false`; sin el módulo `autorizacion` (404) todo está permitido. Es solo interfaz: la seguridad la pone el backend (403).
- **Cabecera de página:** `EncabezadoPagina` (título, descripción y acciones/filtros a la derecha) en lugar de `<h1>` suelto. Sin icono decorativo ni texto encima del título.

### 6. Formularios

- `useAppForm` (`core/components/form/useAppForm.ts`) en lugar de `useForm`: trae los campos ya cableados (valor, `onBlur`, error de Zod tras tocar el campo, `aria-invalid`/`aria-describedby`, id único).

  ```tsx
  const form = useAppForm({ defaultValues, validators: { onSubmit: schema }, onSubmit });
  <form.AppForm>
    <form.Formulario className="space-y-4">
      <form.AppField name="email">{(campo) => <campo.CampoTexto label="Email" type="email" />}</form.AppField>
      <form.BotonEnviar>Guardar</form.BotonEnviar>
    </form.Formulario>
  </form.AppForm>
  ```
- Campos: `CampoTexto`, `CampoSelect` (opciones como hijos), `CampoCheckbox`. `Formulario` llama a `handleSubmit` y se traga el rechazo (el toast lo da la mutación); `BotonEnviar` se bloquea mientras `onSubmit` está en curso. Un campo nuevo se añade en `campos.tsx` y se registra en `useAppForm.ts`.
- Un CRUD nuevo no se escribe a mano: `pnpm gen:module <nombre>` genera también su frontend (ver skill `crear-modulo` del backend).

### 7. Errores de render

- Errores dentro de una ruta: `DefaultErrorComponent` (con el layout intacto y «Reintentar»). Rutas inexistentes: `DefaultNotFoundComponent`. Ambos en `core/router/RouteFallbacks.tsx`.
- Fuera de las rutas (providers, el propio router): `core/components/ErrorBoundary.tsx`, sin hooks del router ni primitivas.

---

## Integración con el Backend en Producción

En producción (`NODE_ENV=prod`), el servidor Hono sobre Bun sirve directamente los artefactos generados en `frontend/dist` y resuelve las rutas cliente mediante fallback SPA hacia `index.html`. Toda modificación debe garantizar que `pnpm build:frontend` compile sin errores.

**PWA:** `public/manifest.webmanifest` (iconos `icono-*.png` y `apple-touch-icon.png`, generados desde `favicon.svg`) y `public/sw.js`, que `main.tsx` registra solo en producción. El SW no cachea la app (assets con hash y datos siempre frescos): solo muestra `public/offline.html` si una navegación falla sin conexión. Si cambias `offline.html`, sube la versión de `CACHE` en `sw.js`.
