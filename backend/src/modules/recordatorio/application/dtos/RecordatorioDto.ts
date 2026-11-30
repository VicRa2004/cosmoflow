import type { TipoRepeticion } from "../../domain/calcularOcurrencia";
import type {
	EstadoRecordatorio,
	PersonaRecordatorio,
} from "../../domain/Recordatorio";

export interface RecordatorioDto {
	id: number;
	usuarioId: number;
	creadorNombre: string;
	organizacionId: number | null;
	organizacionNombre: string | null;
	titulo: string;
	descripcion: string;
	estado: EstadoRecordatorio;
	paraTodos: boolean;
	destinatarioIds: number[];
	destinatarios: PersonaRecordatorio[];
	zonaHoraria: string;
	fechaInicio: string;
	horaLocal: string;
	tipoRepeticion: TipoRepeticion;
	intervalo: number;
	diasSemana: number[];
	fechaFin: string | null;
	maxRepeticiones: number | null;
	proximaOcurrencia: string | null;
	ultimoEnvioEn: string | null;
	ocurrenciasEnviadas: number;
	puedeEditar: boolean;
	createdAt: string;
	updatedAt: string | null;
}
