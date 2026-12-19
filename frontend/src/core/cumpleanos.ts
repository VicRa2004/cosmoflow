export const ANIO_MINIMO_NACIMIENTO = 1900;

const PATRON_FECHA_CIVIL = /^(\d{4})-(\d{2})-(\d{2})$/;

export function esAnioBisiesto(anio: number): boolean {
	return (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
}

/** Devuelve una fecha `Date` como `AAAA-MM-DD` en la zona local del navegador. */
export function fechaLocalIso(fecha: Date): string {
	const anio = String(fecha.getFullYear()).padStart(4, "0");
	const mes = String(fecha.getMonth() + 1).padStart(2, "0");
	const dia = String(fecha.getDate()).padStart(2, "0");
	return `${anio}-${mes}-${dia}`;
}

/**
 * Parsea un día civil `AAAA-MM-DD` sin pasar por `new Date(iso)` (evita desfases UTC).
 * Devuelve `null` si el formato o el día del calendario gregoriano no son válidos.
 */
export function parsearFechaCivil(
	fecha: string,
): { anio: number; mes: number; dia: number } | null {
	const coincidencia = PATRON_FECHA_CIVIL.exec(fecha);
	if (!coincidencia) return null;

	const anio = Number(coincidencia[1]);
	const mes = Number(coincidencia[2]);
	const dia = Number(coincidencia[3]);

	const comprobacion = new Date(Date.UTC(anio, mes - 1, dia));
	if (
		comprobacion.getUTCFullYear() !== anio ||
		comprobacion.getUTCMonth() !== mes - 1 ||
		comprobacion.getUTCDate() !== dia
	) {
		return null;
	}

	return { anio, mes, dia };
}

/**
 * Si `hoy` (fecha local del navegador) coincide con el cumpleaños del usuario,
 * devuelve el año actual y la edad que cumple. Quien nació el 29 de febrero
 * celebra el 28 de febrero en los años no bisiestos.
 */
export function cumpleanosDeHoy(
	fechaNacimiento: string | null | undefined,
	hoy: Date,
): { anio: number; edad: number } | null {
	if (!fechaNacimiento) return null;
	const nacimiento = parsearFechaCivil(fechaNacimiento);
	if (!nacimiento) return null;

	const anioActual = hoy.getFullYear();
	const edad = anioActual - nacimiento.anio;
	if (edad < 1) return null;

	const mesCelebracion = nacimiento.mes;
	const diaCelebracion =
		nacimiento.mes === 2 && nacimiento.dia === 29 && !esAnioBisiesto(anioActual)
			? 28
			: nacimiento.dia;

	if (
		hoy.getMonth() + 1 !== mesCelebracion ||
		hoy.getDate() !== diaCelebracion
	) {
		return null;
	}

	return { anio: anioActual, edad };
}

const formateadorFechaCivil = new Intl.DateTimeFormat("es-ES", {
	day: "numeric",
	month: "long",
	year: "numeric",
});

/** Formatea una fecha civil `AAAA-MM-DD` sin desfase de zona horaria. */
export function formatearFechaCivil(fecha: string): string {
	const partes = parsearFechaCivil(fecha);
	if (!partes) return fecha;
	return formateadorFechaCivil.format(
		new Date(partes.anio, partes.mes - 1, partes.dia),
	);
}
