import { Bell, Plus } from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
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
	useRecordatoriosMutations,
	useRecordatoriosQuery,
} from "../hooks/useRecordatorios";

export function RecordatoriosPage() {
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
				abierto={dialogo !== null}
				inicial={dialogo && dialogo !== "nuevo" ? dialogo : undefined}
				onCerrar={() => setDialogo(null)}
			/>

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
