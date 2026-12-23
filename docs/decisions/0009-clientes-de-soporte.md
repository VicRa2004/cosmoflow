# 0009 — Clientes de soporte: miembros que cuentan como ajenos

**Estado:** aceptada.

## Contexto

El soporte (#422–#426) necesita que personas externas abran tickets sobre proyectos de una organización sin ver nada interno de ella.

## Decisión

- Un cliente es una fila de `miembro_organizacion` con `tipo = cliente`, y **para todo lo interno cuenta como NO miembro**: las consultas de pertenencia exigen `tipo: "interno"`. No se prohíbe endpoint por endpoint; el cliente recibe el mismo 403/404 que alguien de fuera.
- Sus accesos van aparte (`acceso_cliente_proyecto`) y sus permisos son una constante (`PERMISOS_CLIENTE`) que ningún rol puede dar. No tiene roles, no es admin (CHECK en la BD) ni entra en equipos, proyectos o responsables.
- Interno y cliente no se convierten solos (409). Para cambiar de tipo hay que quitarlo y volver a invitarlo. Se puede ser interno en una organización y cliente en otra.
- Revocar borra la membresía y sus accesos; los tickets son de la organización y se quedan.

## Consecuencias

- **Toda consulta nueva sobre `miembro_organizacion` (o `organizacion.miembros`) debe filtrar `tipo: "interno"`**, salvo que quiera incluir clientes a propósito. `aislamientoClientes.e2e.spec.ts` recorre el OpenAPI y falla si un cliente recibe 2xx en una ruta con parámetros; las consultas nuevas sin parámetros en la ruta se añaden a mano a ese test.
- `miembro_equipo`, `integrante_proyecto` y `tarea_responsable` no filtran por tipo: dependen de que los casos de uso no dejen entrar a un cliente.
