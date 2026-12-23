export type { TareaDeTicket, TareasTicket } from "./domain/TareasTicket";
export { TAREA_TOKENS } from "./infrastructure/tokens";
// La búsqueda global filtra las tareas con la misma regla que los listados.
export { visiblePara as tareaVisiblePara } from "./infrastructure/repository/visiblePara";
