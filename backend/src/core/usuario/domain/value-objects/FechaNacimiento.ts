import { UsuarioInvalidoError } from "../error/UsuarioInvalidoError";

export const ANIO_MINIMO_NACIMIENTO = 1900;

const PATRON_FECHA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Valida una fecha de nacimiento como día civil (`AAAA-MM-DD`, sin zona horaria).
 * Comprueba que sea una fecha real del calendario gregoriano, no sea anterior
 * a 1900 y no sea futura respecto a `hoy` (en formato `AAAA-MM-DD`).
 */
export function validarFechaNacimiento(
	valor: string,
	hoy = new Date().toISOString().slice(0, 10),
): string {
	const coincidencia = PATRON_FECHA_CIVIL.exec(valor);
	if (!coincidencia) {
		throw new UsuarioInvalidoError(
			"La fecha de nacimiento debe tener formato AAAA-MM-DD",
		);
	}

	const anio = Number(coincidencia[1]);
	const mes = Number(coincidencia[2]);
	const dia = Number(coincidencia[3]);

	const comprobacion = new Date(Date.UTC(anio, mes - 1, dia));
	if (
		comprobacion.getUTCFullYear() !== anio ||
		comprobacion.getUTCMonth() !== mes - 1 ||
		comprobacion.getUTCDate() !== dia
	) {
		throw new UsuarioInvalidoError("La fecha de nacimiento no es válida");
	}

	if (anio < ANIO_MINIMO_NACIMIENTO) {
		throw new UsuarioInvalidoError(
			`La fecha de nacimiento no puede ser anterior a ${ANIO_MINIMO_NACIMIENTO}`,
		);
	}

	if (valor > hoy) {
		throw new UsuarioInvalidoError(
			"La fecha de nacimiento no puede ser futura",
		);
	}

	return valor;
}
