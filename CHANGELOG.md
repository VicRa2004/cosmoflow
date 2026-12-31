# Changelog

Todos los cambios notables de **Cosmoflow** se documentan en este archivo.
El formato sigue [Keep a Changelog 1.1.0](https://keepachangelog.com/es-ES/1.1.0/) y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).
Consulta la política completa en [docs/actualizaciones.md](docs/actualizaciones.md).

## [Unreleased]

### Añadido
- Base del soporte a clientes (API): miembros de tipo cliente, invitados por proyecto y sin acceso a nada interno; permisos de tickets y clientes en los roles; modelo de datos de tickets.
- API de soporte para la web: accesos del cliente (`GET /api/tickets/accesos`), categorías de tickets (solo para el equipo) y conversión en tarea de tickets cuyo proyecto se borró. Se elimina la columna sin uso `ticketsHabilitados`.
- API de tickets de soporte: alta, listado y detalle, respuestas y notas internas, adjuntos, estados con historial, cierre automático a los 7 días, reapertura por el cliente hasta 14 días y conversión o vínculo con tareas.
- Tiempo real (SSE) extendido en API y web a **notificaciones**, **notas** y **recordatorios** mediante una única conexión e invalidación selectiva por recurso.
- Sidebar web con organizaciones desplegables, proyectos fijados (hasta 5 visibles), selector de organización y popover de secciones en modo colapsado.
- Páginas propias para **Organización** (resumen, notas, tareas, menú lateral y pestañas) y **Proyecto** (vistas Lista, Tablero, Calendario y Línea de tiempo con arrastre).
- Métricas de tareas en API y web (**Mis métricas** y apartado de **Métricas** por organización) con marcas de inicio, revisión y fin.
- App móvil y cliente de escritorio: resumen de organización, proyectos fijados (compartidos con la web), página de proyecto con sus vistas (lista, tablero y calendario; en escritorio también línea de tiempo) y métricas personales y de organización.
- Pestaña **Todas** en Pendientes (web, móvil y escritorio) para separar lo asignado directamente del resto de tareas visibles.
- Cliente de escritorio: modo sin conexión, adjuntos, vista tablero, acciones en lote, comentarios editables con menciones `@`, actividad paginada y mover tarea.
- Cliente de escritorio: búsqueda global en la paleta (`Ctrl+K`), notas en cuadrícula de carpetas con arrastrar para mover, historial de versiones y enlaces `[[Título]]` con las notas que enlazan a cada una.
- Cliente de escritorio: tiempo real, filtros de **Pendientes**, orden y filtros en **Tareas**, duplicar tareas y notas, y arrastrar tareas en el tablero, el calendario y la línea de tiempo.
- Cliente de escritorio: notas de proyecto, archivos adjuntos en notas, importar notas de Obsidian, builds y releases de proyecto, y avatares de organización y equipo.
- Decoración navideña configurable en la web (nieve, luces, gorro y saludo de fiestas).
- Fecha de nacimiento opcional y privada en el perfil web, con felicitación animada el día del cumpleaños.

### Cambiado
- Rediseño móvil en tablas web, editor de notas (corrección de listas con `Backspace` y menú contextual) y navegación.
- Tablas en Markdown de notas y tareas con bordes más visibles y encabezado destacado.
- Web más rápida: los archivos de la aplicación se sirven comprimidos y quedan en la caché del navegador.
- Web: barra de formato y menú de acciones de las notas rehechos para móvil; filtros de Tareas plegados en móvil; el botón de completar queda siempre a la vista en las tablas de tareas.
- Web: las pestañas de la organización usan el mismo estilo que el resto (subrayado, sin iconos).
- Web: los encabezados de notas y tareas se ven igual al editar y al leer, siempre por debajo del título.
- Página de privacidad actualizada para declarar archivos adjuntos y unificación del logo en el login móvil.

### Seguridad
- Parches de vulnerabilidades de producción en dependencias del monorepo.
- El rol `USUARIO` ya no puede listar a los demás usuarios: exponía el nombre y el email de todos (migración incluida).

### Corregido
- Web: salir de una tarea con cambios sin guardar ya pide confirmación.
- Web: abrir una organización a la que no se tiene acceso muestra un aviso claro en lugar de «Algo salió mal».
- Web: en la paleta `Ctrl+K` y en los selectores con buscador, la opción elegida con las flechas queda siempre a la vista.
- Web: en tablet y móvil, las tablas de Usuarios y Auditoría ya no esconden las acciones, y Usuarios muestra el rol y el estado.
- Web: en móvil, la pestaña activa podía quedar fuera de la vista, y el título de la página de privacidad también.
- Cliente de escritorio: crear una tarea dentro de un equipo o proyecto daba error.
- Los proyectos fijados que se borran (o a los que se pierde el acceso) ya no ocupan uno de los 5 lugares. Se conservan y vuelven si el proyecto se restaura y hay sitio.
- Tiempo real: al recargar la página, la conexión nueva podía dejar de recibir avisos a los pocos segundos.
- Web: al eliminar una tarea desde su página, a veces salía «Algo salió mal» en vez de volver a la lista.

## [0.18.0] - 2026-12-07

### Añadido
- App móvil: modo sin conexión completo para notas, carpetas y tareas personales.
- Organizaciones: permiso `tareas:asignar` y bloqueo de autoescalada de roles.
- MCP: herramienta `enlace_para_adjuntar` para archivos grandes o adjuntos enviados desde el chat.

### Corregido
- La vista **Pendientes** vuelve a incluir todas las tareas visibles del usuario.

[Unreleased]: https://github.com/VicRa2004/cosmoflow/compare/v0.18.0...HEAD
[0.18.0]: https://github.com/VicRa2004/cosmoflow/releases/tag/v0.18.0
