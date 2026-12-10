/** Del 1 de diciembre al 12 de enero, ambos incluidos (hora local). */
export const esTemporadaNavidena = (fecha: Date) =>
	fecha.getMonth() === 11 || (fecha.getMonth() === 0 && fecha.getDate() <= 12);

/** Fiesta de hoy para saludar una vez: Navidad (24-25 dic) o Año Nuevo (31 dic-1 ene); si no, `null`. */
export function fiestaDeHoy(
	fecha: Date,
): { clave: string; mensaje: string } | null {
	const mes = fecha.getMonth();
	const dia = fecha.getDate();
	if (mes === 11 && (dia === 24 || dia === 25)) {
		return {
			clave: `navidad-${fecha.getFullYear()}`,
			mensaje: "Feliz Navidad",
		};
	}
	if ((mes === 11 && dia === 31) || (mes === 0 && dia === 1)) {
		const anio = fecha.getFullYear() + (mes === 11 ? 1 : 0);
		return { clave: `anio-nuevo-${anio}`, mensaje: `Feliz Año Nuevo ${anio}` };
	}
	return null;
}
