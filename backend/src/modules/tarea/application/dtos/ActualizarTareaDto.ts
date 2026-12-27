import type { CamposTareaDto } from "./CrearTareaDto";

export type ActualizarTareaDto = Partial<CamposTareaDto> & {
	/** Concurrencia optimista: si no coincide con la versión actual responde 409. */
	versionEsperada?: number;
};
