import {
	AlarmClock,
	Building2,
	Pause,
	Pencil,
	Play,
	Repeat,
	Trash2,
	User,
	Users,
} from "lucide-react";
import { Badge } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import type { RecordatorioDto } from "../api/recordatoriosApi";
import {
	formatearFechaHoraProxima,
	formatearRepeticion,
} from "../utils/formatearRepeticion";

const BADGE_ESTADO: Record<
	RecordatorioDto["estado"],
	{ texto: string; variant: "success" | "warning" | "default" }
> = {
	activo: { texto: "Activo", variant: "success" },
	pausado: { texto: "Pausado", variant: "warning" },
	terminado: { texto: "Terminado", variant: "default" },
};

interface TarjetaRecordatorioProps {
	recordatorio: RecordatorioDto;
	ocupado: boolean;
	onEditar: () => void;
	onPausar: () => void;
	onActivar: () => void;
	onEliminar: () => void;
}

export function TarjetaRecordatorio({
	recordatorio,
	ocupado,
	onEditar,
	onPausar,
	onActivar,
	onEliminar,
}: TarjetaRecordatorioProps) {
	const estado = BADGE_ESTADO[recordatorio.estado];
	const proxima = formatearFechaHoraProxima(
		recordatorio.proximaOcurrencia,
		recordatorio.zonaHoraria,
	);

	return (
		<article className="flex flex-col justify-between gap-3 rounded-lg border border-borde bg-superficie p-4 sm:flex-row sm:items-center">
			<div className="min-w-0 space-y-1.5">
				<div className="flex flex-wrap items-center gap-2">
					<h2 className="truncate text-sm font-medium text-tinta">
						{recordatorio.titulo}
					</h2>
					<Badge variant={estado.variant}>{estado.texto}</Badge>
					{recordatorio.organizacionNombre ? (
						<Badge variant="purple" className="gap-1">
							<Building2 className="h-3 w-3" />
							{recordatorio.organizacionNombre}
						</Badge>
					) : (
						<Badge className="gap-1">
							<User className="h-3 w-3" />
							Personal
						</Badge>
					)}
				</div>

				{recordatorio.descripcion && (
					<p className="line-clamp-2 text-xs text-tinta-suave">
						{recordatorio.descripcion}
					</p>
				)}

				<div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-tinta-tenue">
					<span className="inline-flex items-center gap-1">
						<AlarmClock className="h-3.5 w-3.5" />
						{proxima
							? `Próximo: ${proxima} (${recordatorio.zonaHoraria})`
							: `${recordatorio.fechaInicio} ${recordatorio.horaLocal} (${recordatorio.zonaHoraria})`}
					</span>
					<span className="inline-flex items-center gap-1">
						<Repeat className="h-3.5 w-3.5" />
						{formatearRepeticion(recordatorio)}
					</span>
					{recordatorio.organizacionId !== null && (
						<span className="inline-flex items-center gap-1">
							<Users className="h-3.5 w-3.5" />
							{recordatorio.paraTodos
								? "Toda la organización"
								: recordatorio.destinatarios.map((d) => d.nombre).join(", ")}
						</span>
					)}
				</div>
			</div>

			{recordatorio.puedeEditar && (
				<div className="flex shrink-0 items-center gap-1.5">
					{recordatorio.estado === "activo" ? (
						<Button
							variant="ghost"
							size="sm"
							disabled={ocupado}
							onClick={onPausar}
							title="Pausar"
						>
							<Pause className="h-3.5 w-3.5" />
							<span className="hidden md:inline">Pausar</span>
						</Button>
					) : (
						<Button
							variant="ghost"
							size="sm"
							disabled={ocupado}
							onClick={onActivar}
							title="Activar"
						>
							<Play className="h-3.5 w-3.5" />
							<span className="hidden md:inline">Activar</span>
						</Button>
					)}
					<Button
						variant="ghost"
						size="sm"
						disabled={ocupado}
						onClick={onEditar}
						title="Editar"
					>
						<Pencil className="h-3.5 w-3.5" />
						<span className="hidden md:inline">Editar</span>
					</Button>
					<Button
						variant="dangerGhost"
						size="sm"
						disabled={ocupado}
						onClick={onEliminar}
						title="Enviar a la papelera"
					>
						<Trash2 className="h-3.5 w-3.5" />
						<span className="hidden md:inline">Eliminar</span>
					</Button>
				</div>
			)}
		</article>
	);
}
