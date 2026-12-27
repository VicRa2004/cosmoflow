import type { Nota } from "../../domain/Nota";
import type { NotaDto } from "../dtos/NotaDto";

export const NotaMapper = {
	toDto(nota: Nota): NotaDto {
		const proyecto = nota.getProyecto();
		return {
			id: nota.getId(),
			...nota.getDatos(),
			isCifrada: nota.getDatos().sobre !== null,
			organizacionId: proyecto?.organizacionId ?? null,
			proyectoId: proyecto?.proyectoId ?? null,
			updatedAt: nota.getUpdatedAt()?.toISOString() ?? "",
			createdAt: nota.getCreatedAt()?.toISOString() ?? "",
			version: nota.getVersion(),
		};
	},

	/** Para listados: sin el sobre. */
	toResumen(nota: Nota): NotaDto {
		const { sobre: _, ...dto } = NotaMapper.toDto(nota);
		return dto;
	},
};
