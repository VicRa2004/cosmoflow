import type { CamposNotaDto } from "./CrearNotaDto";

export type ActualizarNotaDto = Partial<CamposNotaDto> & {
	/** Concurrencia optimista: si no coincide con la versión actual responde 409. */
	versionEsperada?: number;
};
