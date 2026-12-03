import type { TipoRepeticion } from "../../domain/calcularOcurrencia";

export interface CrearRecordatorioDto {
	titulo: string;
	descripcion?: string;
	organizacionId?: number | null;
	paraTodos?: boolean;
	destinatarioIds?: number[];
	zonaHoraria?: string;
	fechaInicio: string;
	horaLocal: string;
	tipoRepeticion?: TipoRepeticion;
	intervalo?: number;
	diasSemana?: number[];
	fechaFin?: string | null;
	maxRepeticiones?: number | null;
}
