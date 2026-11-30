import type { Recordatorio } from "../../domain/Recordatorio";
import type { RecordatorioDto } from "../dtos/RecordatorioDto";

export const RecordatorioMapper = {
	toDto(recordatorio: Recordatorio, puedeEditar = true): RecordatorioDto {
		const datos = recordatorio.getDatos();
		const ejecucion = recordatorio.getEjecucion();
		const meta = recordatorio.getMetadatos();
		return {
			id: recordatorio.getId(),
			usuarioId: recordatorio.getUsuarioId(),
			creadorNombre: meta.creadorNombre ?? "",
			organizacionId: datos.organizacionId,
			organizacionNombre: meta.organizacionNombre ?? null,
			titulo: datos.titulo,
			descripcion: datos.descripcion,
			estado: ejecucion.estado,
			paraTodos: datos.paraTodos,
			destinatarioIds: datos.destinatarioIds,
			destinatarios: meta.destinatarios ?? [],
			zonaHoraria: datos.zonaHoraria,
			fechaInicio: datos.fechaInicio,
			horaLocal: datos.horaLocal,
			tipoRepeticion: datos.tipoRepeticion,
			intervalo: datos.intervalo,
			diasSemana: datos.diasSemana,
			fechaFin: datos.fechaFin,
			maxRepeticiones: datos.maxRepeticiones,
			proximaOcurrencia: ejecucion.proximaOcurrencia?.toISOString() ?? null,
			ultimoEnvioEn: ejecucion.ultimoEnvioEn?.toISOString() ?? null,
			ocurrenciasEnviadas: ejecucion.ocurrenciasEnviadas,
			puedeEditar,
			createdAt: meta.createdAt?.toISOString() ?? "",
			updatedAt: meta.updatedAt?.toISOString() ?? null,
		};
	},
};
