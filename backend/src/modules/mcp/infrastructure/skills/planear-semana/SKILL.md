---

name: planear-semana
description: Reparte las tareas pendientes de Cosmoflow en los próximos 7 días según prioridad y vencimiento, y propone fechas nuevas. Úsala cuando el usuario quiera planear la semana u organizar su carga de trabajo.
---

# Planear la semana

1. Llama a `listar_pendientes` (hasta 100) y a `listar_tareas_por_fechas` desde hoy hasta dentro de 7 días.
2. Propón un plan día a día:
   - Primero lo vencido y lo de prioridad alta.
   - Respeta las dependencias: una tarea `bloqueada` va después de todas sus `dependencias` pendientes.
   - No pongas más de 3–4 tareas grandes por día; las subtareas pendientes dan una idea del tamaño.
3. Señala lo que **no cabe** en la semana y qué propondrías (mover fecha, delegar, partir en subtareas).
4. **Pregunta antes de cambiar fechas o prioridades.** Con el visto bueno, usa `accion_lote_tareas` para cambios masivos de prioridad, estado o tags, y `actualizar_tarea` con `fechaInicio` / `fechaVencimiento` (`AAAA-MM-DD`) para fechas.
