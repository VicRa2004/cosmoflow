# 04 — Webhooks salientes y agentes reactivos

- **Pilar:** AX + DX
- **Ola sugerida:** 2 (Diferenciadores clave)
- **Impacto / Esfuerzo:** Muy alto / Medio
- **Dependencias:** [03 — Gobernanza y seguridad](03-gobernanza-y-seguridad-agentes.md) (trazabilidad e identidad de tokens/agentes que respondan al webhook).

## Objetivo y por qué importa

Hoy los agentes trabajan en modo *pull*: un humano tiene que invocarlos o el agente debe hacer polling periódico para saber si hay trabajo nuevo. Con **webhooks salientes firmados** construidos sobre el `eventos-outbox` que Cosmoflow ya tiene, el flujo pasa a ser reactivo:

- Etiquetar una tarea con `agente` o mencionarlo dispara automáticamente un worker o workflow de GitHub Actions.
- Un ticket nuevo o un `release.publicado` puede notificar a Discord/Slack, CI o sistemas externos.
- El historial de entregas y reintentos garantiza que no se pierdan eventos aunque el receptor caiga temporalmente.

## Estado actual en Cosmoflow

- El módulo `eventos-outbox` (`backend/src/modules/eventos-outbox/`) ya guarda los eventos de dominio en la tabla `evento_outbox` dentro de la misma transacción que los datos (`TOKENS.UnitOfWork`), con entrega «al menos una vez», reserva con `FOR UPDATE SKIP LOCKED`, reintentos (hasta 10) y purga de procesados a los 7 días.
- Los módulos `auditoria` y `tiempo-real` ya consumen eventos de `TOKENS.EventBus`.
- No existe aún un módulo de webhooks salientes ni tabla de suscripciones o entregas.
- `backend/src/modules/tarea/domain/event/` ya emite eventos clave (`TareaCreadaEvent`, `TareaActualizadaEvent`, `TareaEstadoCambiadoEvent`, `ResponsablesAsignadosEvent`, `TareaComentadaEvent`, `TareaMencionadosEvent`, `TareaMovidaEvent`, `TareaEliminadaEvent`, `TareaRestauradaEvent`).

## Propuesta de mejora

### 1. Nuevo módulo enchufable `webhook`

Siguiendo la arquitectura de `backend/AGENTS.md` (módulo opcional en `src/modules.ts`):

- **Modelos Prisma propuestos:**
  - `Webhook`: `id`, `organizacionId`, `proyectoId?` (opcional para acotarlo a un proyecto), `nombre`, `url`, `secretoCifrado` (cifrado en reposo como `DosPasos.secretoCifrado`, AES-256-GCM), `eventos` (`String[]`), `filtrosJson` (opcional: por `tagIds`, `prioridad`, etc.), `isActivo`, `createdAt`, `updatedAt`.
  - `EntregaWebhook`: `id`, `webhookId`, `eventoId`/`nombreEvento`, `payload` (resumen), `intento`, `statusHttp?`, `duracionMs?`, `error?`, `entregadoEn?`, `proximoIntentoEn?`.
- **API REST** (montada bajo `/api/organizaciones/{id}/webhooks`, con permiso propio en `PERMISOS_ORGANIZACION`, p. ej. `webhooks:gestionar`):
  - CRUD de webhooks, rotar secreto, pausar/activar.
  - `GET /{webhookId}/entregas` (historial paginado de entregas y errores).
  - `POST /{webhookId}/probar` (dispara un evento sintético `webhook.ping`).
  - `POST /{webhookId}/entregas/{entregaId}/reenviar`.

### 2. Entrega segura, firma y reintentos

- **Firma criptográfica `HMAC-SHA256`:** cabeceras estándar, p. ej.:
  - `X-Cosmoflow-Evento: tarea.en_revision`
  - `X-Cosmoflow-Entrega: <id-unico-idempotente>`
  - `X-Cosmoflow-Timestamp: <unix-seconds>`
  - `X-Cosmoflow-Firma: sha256=<hmac(timestamp + "." + body)>`
- **Prevención de SSRF:** validar URLs de destino (solo `https://` en prod; bloquear IPs privadas, loopback y metadata cloud salvo flag explícito de desarrollo).
- **Reintentos con backoff exponencial** gestionados con `TOKENS.Scheduler` (separado del despacho principal de `eventos-outbox` para que un receptor lento no frene auditoría ni notificaciones).
- **Auto-desactivación** o aviso a administradores tras N fallos consecutivos prolongados.

### 3. Catálogo de eventos y filtros

Eventos iniciales recomendados:
- **Tareas:** `tarea.creada`, `tarea.asignada`, `tarea.estado_cambiado`, `tarea.en_revision`, `tarea.comentada`, `tarea.mencionados`, `tarea.eliminada`, `tarea.restaurada`.
- **Tickets:** `ticket.creado`, `ticket.respondido`, `ticket.estado_cambiado`.
- **Releases:** `release.creado`, `release.publicado`.
- **Proyectos:** `proyecto.actualizado`.

Filtros opcionales en la suscripción: `proyectoId`, `equipoId`, `tagIds` (p. ej. solo disparar si la tarea tiene el tag `agente`).

### 4. UI en Frontend

- Pestaña **Webhooks** (o sección dentro de Integraciones de la organización): alta/edición, selección de eventos y filtros, revelación única del secreto al crear/rotar, botón de prueba y log de entregas recientes con código HTTP y botón de reenvío.

## Preguntas abiertas para indagar

- ¿Conviene enviar un payload mínimo (`{ evento, id, organizacionId, proyectoId, datosClave }`) y dejar que el receptor consulte la API con su token, o enviar el DTO completo de la entidad (cuidando de nunca filtrar notas internas de tickets ni notas cifradas)?
- ¿Los webhooks deben poder crearse también a nivel personal o solo de organización/proyecto?
- ¿Qué política de retención queremos para `EntregaWebhook` (ej. purgar a los 14 o 30 días)?
- ¿Debe incluirse una plantilla lista para GitHub Actions (`workflow_dispatch` / `repository_dispatch`) en la documentación para que sea trivial conectar un agente?
- ¿Cómo manejar bucles infinitos cuando un agente dispara una actualización que vuelve a emitir el evento al que está suscrito? (Probablemente incluir `origen: { tipo: "sesion" | "token", tokenPersonalId? }` en el payload y opción *"ignorar eventos generados por este token"*.)

## Tareas candidatas para Cosmoflow

- [ ] Definir el contrato de eventos salientes, cabeceras de firma HMAC-SHA256 y esquema de prevención de bucles (`origen`)
- [ ] Crear modelos Prisma `Webhook` y `EntregaWebhook` con migración y permiso `webhooks:gestionar` en `PERMISOS_ORGANIZACION`
- [ ] Implementar módulo `backend/src/modules/webhook/` (CRUD, rotación de secreto, cifrado AES-256-GCM y protección SSRF)
- [ ] Suscribir el módulo al bus de `eventos-outbox` para encolar entregas filtradas por proyecto/tag sin bloquear otros subscribers
- [ ] Implementar dispatcher con backoff exponencial, timeout corto, auto-desactivación tras fallos y purga en `TOKENS.Scheduler`
- [ ] Añadir endpoints de prueba (`ping`), listado de entregas y reenvío manual, regenerar `schema.gen.ts` y crear tests e2e
- [ ] Construir la UI de gestión de webhooks y visor de entregas en `frontend/`
- [ ] Documentar guía rápida y ejemplo de receptor (GitHub Actions / worker de agente)
