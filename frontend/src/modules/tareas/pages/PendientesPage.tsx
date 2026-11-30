import { ListTodo } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { TablaPendientes } from "../components/TablaPendientes";
import { usePendientesQuery } from "../hooks/useTareasQuery";

/** Pestaña «Por hacer» de la portada: lo abierto, lo que vence antes primero (RN-43). */
export function PendientesPage() {
	const [pagina, setPagina] = useState(1);
	return (
		<TablaPendientes
			etiqueta="Tareas por hacer"
			consulta={usePendientesQuery(pagina, true)}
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
