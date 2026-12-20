import { Link, Outlet } from "@tanstack/react-router";
import { useAuthStore } from "@/core/auth/store";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { Pestanas, pestanaProps } from "@/core/components/ui/Pestanas";
import {
	limiteOrganizacionesPendientes,
	usePreferenciasQuery,
} from "@/modules/configuracion/hooks/usePreferencias";
import { MenuNuevo } from "../components/MenuNuevo";
import {
	useEsperandoRevisionQuery,
	usePendientesQuery,
	usePorRevisarQuery,
} from "../hooks/useTareasQuery";

const conTotal = (etiqueta: string, total?: number) =>
	total ? `${etiqueta} (${total})` : etiqueta;

/** Portada: cabecera y pestañas (por hacer, por revisar, esperando revisión, todas). */
export function PendientesLayout() {
	const nombre = useAuthStore((state) => state.usuario?.nombre);
	const { data: preferencias } = usePreferenciasQuery();
	// Primera página de cada pestaña: comparten caché con ella y dan el total.
	const porHacer = usePendientesQuery(1, true).data?.totalElementos;
	const porRevisar = usePorRevisarQuery(1).data?.totalElementos;
	const esperando = useEsperandoRevisionQuery(1).data?.totalElementos;
	const secciones = [
		{ to: "/dashboard", etiqueta: conTotal("Por hacer", porHacer) },
		{
			to: "/dashboard/por-revisar",
			etiqueta: conTotal("Por revisar", porRevisar),
		},
		{
			to: "/dashboard/esperando-revision",
			etiqueta: conTotal("Esperando revisión", esperando),
		},
		{ to: "/dashboard/todas", etiqueta: "Todas" },
		{ to: "/dashboard/metricas", etiqueta: "Mis métricas" },
	] as const;

	return (
		<div className="space-y-6">
			<EncabezadoPagina
				titulo="Pendientes"
				descripcion={nombre ? `Hola, ${nombre}.` : undefined}
			>
				<MenuNuevo
					soloTareas={!preferencias?.pendientesNotas}
					organizaciones={limiteOrganizacionesPendientes(preferencias)}
				/>
			</EncabezadoPagina>
			<Pestanas etiqueta="Secciones de pendientes">
				{secciones.map(({ to, etiqueta }) => (
					<Link
						key={to}
						to={to}
						activeOptions={{ exact: true }}
						{...pestanaProps}
					>
						{etiqueta}
					</Link>
				))}
			</Pestanas>
			<Outlet />
		</div>
	);
}
