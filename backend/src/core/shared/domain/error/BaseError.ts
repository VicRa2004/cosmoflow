import type { CodigoError } from "./codigosError";

export interface OpcionesBaseError {
	codigo?: CodigoError;
	detalles?: Record<string, unknown>;
}

export class BaseError extends Error {
	code!: number;
	readonly codigo?: string;
	readonly detalles?: Record<string, unknown>;

	constructor(message: string, code: number, opciones?: OpcionesBaseError) {
		super(message);
		this.code = code;
		this.codigo = opciones?.codigo;
		this.detalles = opciones?.detalles;
	}
}
