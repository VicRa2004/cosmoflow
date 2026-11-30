import type { TipoRepeticion } from "../../domain/calcularOcurrencia";

export interface ActualizarRecordatorioDto {
	titulo?: string;
	descripcion?: string;
	paraTodos?: boolean;
	destinatarioIds?: number[];
	zonaHoraria?: string;
	fechaInicio?: string;
	horaLocal?: string;
	tipoRepeticion?: TipoRepeticion;
	intervalo?: number;
	diasSemana?: number[];
	fechaFin?: string | null;
	maxRepeticiones?: number | null;
}
