import { ClipboardCheck, Hourglass } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { TablaPendientes } from "../components/TablaPendientes";
import {
	useEsperandoRevisionQuery,
	usePorRevisarQuery,
} from "../hooks/useTareasQuery";

/** Pestaña «Por revisar»: las entregadas que me toca aprobar o devolver. */
export function PorRevisarPage() {
	const [pagina, setPagina] = useState(1);
	return (
		<TablaPendientes
			etiqueta="Tareas por revisar"
			consulta={usePorRevisarQuery(pagina)}
			onCambioPagina={setPagina}
			conResponsables
			vacio={
				<EmptyState
					icono={ClipboardCheck}
					titulo="Nada por revisar"
					descripcion="Cuando te entreguen una tarea que revisas tú, aparecerá aquí."
				/>
			}
		/>
	);
}

/** Pestaña «Esperando revisión»: las que entregué y aún no revisan. */
export function EsperandoRevisionPage() {
	const [pagina, setPagina] = useState(1);
	return (
		<TablaPendientes
			etiqueta="Tareas esperando revisión"
			consulta={useEsperandoRevisionQuery(pagina)}
			onCambioPagina={setPagina}
			conResponsables
			vacio={
				<EmptyState
					icono={Hourglass}
					titulo="Nada esperando revisión"
					descripcion="Las tareas de equipo o proyecto que entregues aparecerán aquí hasta que las revisen."
				/>
			}
		/>
	);
}
