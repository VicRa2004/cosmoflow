import { useNavigate } from "@tanstack/react-router";
import {
	AlarmClock,
	Bell,
	Building2,
	Plus,
	Repeat,
	User,
	Users,
} from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { Badge } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Dialog } from "@/core/components/ui/Dialog";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { EncabezadoPagina } from "@/core/components/ui/EncabezadoPagina";
import { Select } from "@/core/components/ui/Select";
import { Spinner } from "@/core/components/ui/Spinner";
import { Paginacion } from "@/core/components/ui/Table";
import type {
	EstadoRecordatorio,
	RecordatorioDto,
} from "../api/recordatoriosApi";
import { RecordatorioDialog } from "../components/RecordatorioDialog";
import { TarjetaRecordatorio } from "../components/TarjetaRecordatorio";
import {
	useRecordatorioQuery,
	useRecordatoriosMutations,
	useRecordatoriosQuery,
} from "../hooks/useRecordatorios";
import {
	formatearFechaHoraProxima,
	formatearRepeticion,
} from "../utils/formatearRepeticion";

export function RecordatoriosPage({ idAbrir }: { idAbrir?: number } = {}) {
	const navigate = useNavigate();
	const { puede } = usePermisos();
	const [pagina, setPagina] = useState(1);
	const [ambito, setAmbito] = useState<"" | "personal" | "organizacion">("");
	const [estado, setEstado] = useState<"" | EstadoRecordatorio>("");
	const [dialogo, setDialogo] = useState<RecordatorioDto | "nuevo" | null>(
		null,
	);
	const [aBorrar, setABorrar] = useState<RecordatorioDto | null>(null);

	const { data, isLoading, error } = useRecordatoriosQuery({
		pagina,
		limite: 20,
		ambito: ambito || undefined,
		estado: estado || undefined,
	});
	const { data: recordatorioUrl } = useRecordatorioQuery(idAbrir);
	const abiertoPorUrl =
		idAbrir !== undefined && recordatorioUrl?.id === idAbrir
			? recordatorioUrl
			: undefined;
	const editarPorUrl = abiertoPorUrl?.puedeEditar ? abiertoPorUrl : undefined;
	const soloLectura =
		abiertoPorUrl && !abiertoPorUrl.puedeEditar ? abiertoPorUrl : undefined;

	const limpiarIdUrl = () => {
		if (idAbrir !== undefined) {
			navigate({ to: "/recordatorios", search: {}, replace: true });
		}
	};

	const { pausar, activar, eliminar } = useRecordatoriosMutations();
	const ocupado = pausar.isPending || activar.isPending || eliminar.isPending;

	return (
		<div className="space-y-6">
			<EncabezadoPagina
				titulo="Recordatorios"
				descripcion="Avisos independientes para pagos, renovaciones, reuniones o cualquier fecha clave."
			>
				<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center xl:flex-nowrap">
					<div className="w-full sm:w-44 sm:shrink-0">
						<Select
							aria-label="Filtrar por ámbito"
							value={ambito}
							onChange={(e) => {
								setAmbito(e.target.value as "" | "personal" | "organizacion");
								setPagina(1);
							}}
						>
							<option value="">Todos los ámbitos</option>
							<option value="personal">Personales</option>
							<option value="organizacion">Organización</option>
						</Select>
					</div>
					<div className="w-full sm:w-36 sm:shrink-0">
						<Select
							aria-label="Filtrar por estado"
							value={estado}
							onChange={(e) => {
								setEstado(e.target.value as "" | EstadoRecordatorio);
								setPagina(1);
							}}
						>
							<option value="">Todos</option>
							<option value="activo">Activos</option>
							<option value="pausado">Pausados</option>
							<option value="terminado">Terminados</option>
						</Select>
					</div>
					{puede("recordatorios:crear") && (
						<Button onClick={() => setDialogo("nuevo")}>
							<Plus className="h-4 w-4" />
							Nuevo recordatorio
						</Button>
					)}
				</div>
			</EncabezadoPagina>

			{isLoading ? (
				<div className="flex justify-center py-12 text-tinta-tenue">
					<Spinner />
				</div>
			) : error ? (
				<p className="rounded-lg border border-rose-500/40 bg-rose-950/20 p-4 text-sm text-rose-400">
					No se pudieron cargar los recordatorios.
				</p>
			) : !data || data.datos.length === 0 ? (
				<EmptyState
					icono={Bell}
					titulo="No hay recordatorios"
					descripcion="Crea uno para recibir un aviso a la hora indicada, una vez o de forma periódica."
				/>
			) : (
				<div className="space-y-3">
					{data.datos.map((r) => (
						<TarjetaRecordatorio
							key={r.id}
							recordatorio={r}
							ocupado={ocupado}
							onEditar={() => setDialogo(r)}
							onPausar={() => pausar.mutate(r.id)}
							onActivar={() => activar.mutate(r.id)}
							onEliminar={() => setABorrar(r)}
						/>
					))}
					{data.totalPaginas > 1 && (
						<Paginacion
							pagina={data.pagina}
							totalPaginas={data.totalPaginas}
							totalElementos={data.totalElementos}
							onCambioPagina={setPagina}
						/>
					)}
				</div>
			)}

			<RecordatorioDialog
				abierto={dialogo !== null || editarPorUrl !== undefined}
				inicial={dialogo && dialogo !== "nuevo" ? dialogo : editarPorUrl}
				onCerrar={() => {
					setDialogo(null);
					limpiarIdUrl();
				}}
			/>

			<Dialog
				abierto={soloLectura !== undefined}
				onCerrar={limpiarIdUrl}
				titulo={soloLectura?.titulo ?? "Recordatorio"}
				className="max-w-lg"
			>
				{soloLectura && (
					<div className="space-y-3 text-sm text-tinta-suave">
						<div className="flex flex-wrap items-center gap-2">
							{soloLectura.organizacionNombre ? (
								<Badge variant="purple" className="gap-1">
									<Building2 className="h-3 w-3" />
									{soloLectura.organizacionNombre}
								</Badge>
							) : (
								<Badge className="gap-1">
									<User className="h-3 w-3" />
									Personal
								</Badge>
							)}
						</div>
						{soloLectura.descripcion && (
							<p className="whitespace-pre-wrap text-tinta">
								{soloLectura.descripcion}
							</p>
						)}
						<div className="space-y-1.5 text-xs text-tinta-tenue">
							<p className="flex items-center gap-1.5">
								<AlarmClock className="h-3.5 w-3.5" />
								{formatearFechaHoraProxima(
									soloLectura.proximaOcurrencia,
									soloLectura.zonaHoraria,
								)
									? `Próximo: ${formatearFechaHoraProxima(soloLectura.proximaOcurrencia, soloLectura.zonaHoraria)} (${soloLectura.zonaHoraria})`
									: `${soloLectura.fechaInicio} ${soloLectura.horaLocal} (${soloLectura.zonaHoraria})`}
							</p>
							<p className="flex items-center gap-1.5">
								<Repeat className="h-3.5 w-3.5" />
								{formatearRepeticion(soloLectura)}
							</p>
							{soloLectura.organizacionId !== null && (
								<p className="flex items-center gap-1.5">
									<Users className="h-3.5 w-3.5" />
									{soloLectura.paraTodos
										? "Toda la organización"
										: soloLectura.destinatarios.map((d) => d.nombre).join(", ")}
								</p>
							)}
						</div>
					</div>
				)}
			</Dialog>

			<ConfirmDialog
				abierto={aBorrar !== null}
				titulo="¿Enviar recordatorio a la papelera?"
				mensaje={`«${aBorrar?.titulo ?? ""}» pasará a la papelera durante 30 días.`}
				textoConfirmar="Enviar a la papelera"
				peligroso
				isLoading={eliminar.isPending}
				onCancelar={() => setABorrar(null)}
				onConfirmar={() =>
					aBorrar &&
					eliminar.mutate(aBorrar.id, { onSuccess: () => setABorrar(null) })
				}
			/>
		</div>
	);
}
