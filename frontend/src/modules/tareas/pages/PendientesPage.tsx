import { ListTodo } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { TablaPendientes } from "../components/TablaPendientes";
import { usePendientesQuery } from "../hooks/useTareasQuery";

/**
 * Pestaña «Por hacer» de la portada: lo abierto, lo que vence antes primero (RN-43).
 * Con `todas`, la pestaña «Todas»: también lo de organizaciones, equipos y proyectos.
 */
export function PendientesPage({ todas }: { todas?: boolean }) {
	const [pagina, setPagina] = useState(1);
	return (
		<TablaPendientes
			etiqueta={todas ? "Todas las tareas abiertas" : "Tareas por hacer"}
			consulta={usePendientesQuery(pagina, true, todas)}
			onCambioPagina={setPagina}
			vacio={
				<EmptyState
					icono={ListTodo}
					titulo="Nada pendiente"
					descripcion="Crea una tarea y aparecerá aquí, ordenada por vencimiento."
				/>
			}
		/>
	);
}
