---

name: resumen-del-dia
description: Resumen del día del usuario en Cosmoflow (vencidas, para hoy, en progreso y avisos sin leer) con las tres cosas que haría primero. Úsala cuando pregunte qué tiene hoy, por dónde empezar o pida su resumen diario.
---

# Resumen del día

1. Llama a `listar_pendientes` (hasta 100) y a `listar_notificaciones` con solo las no leídas.
2. Agrupa las tareas con la fecha de hoy del usuario:
   - **Vencidas**: `fechaVencimiento` anterior a hoy.
   - **Vencen hoy**.
   - **En progreso**: `estado = en_progreso` que no estén arriba.
   - **Avisos sin leer**: una línea por notificación.
3. Señala las bloqueadas (`bloqueada: true`): no se pueden empezar hasta completar (o cancelar) todas sus `dependencias`.
4. Termina con **las 3 cosas que harías primero** (vencidas y prioridad alta antes) y por qué, en una frase cada una.

Sé breve. Si el cliente pinta vistas, ofrece abrir `mostrar_pendientes` al final.
No cambies nada sin preguntar.
