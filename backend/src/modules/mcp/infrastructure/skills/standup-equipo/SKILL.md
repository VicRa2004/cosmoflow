---

name: standup-equipo
description: Prepara el standup de un equipo de Cosmoflow - qué terminó, en qué está y qué bloquea a cada miembro. Úsala cuando el usuario pida el standup, el estado o el avance de un equipo.
---

# Standup del equipo

1. Si el usuario da un nombre y no un id, búscalo con `listar_organizaciones` y `listar_equipos`. Si hay varios parecidos, pregunta.
2. Saca los nombres con `listar_miembros` de la organización.
3. Usa `listar_tareas` con el `equipoId`, una vez por estado: `completada`, `en_revision`, `en_progreso` y `pendiente`.
4. Agrupa por responsable (`responsableIds`; las que no tienen, aparte):
   - **Terminó**: completadas.
   - **En curso**: en progreso y en revisión (a la espera del revisor).
   - **Bloqueado o vencido**: `bloqueada: true` o `fechaVencimiento` pasada.
5. Cierra con los riesgos del equipo en dos o tres líneas.

No reasignes ni cambies tareas sin preguntar.
