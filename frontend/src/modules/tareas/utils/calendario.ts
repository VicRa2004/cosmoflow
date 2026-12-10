/** AAAA-MM-DD en hora local. */
export const diaLocal = (fecha: Date) => fecha.toLocaleDateString("sv-SE");

/**
 * Los días (AAAA-MM-DD) de la cuadrícula de un mes: semanas completas de lunes
 * a domingo que lo cubren. `mes` va de 0 a 11, como en `Date`.
 */
export function diasDelMes(anio: number, mes: number): string[] {
	// getDay(): 0 = domingo; con lunes primero, el domingo retrocede 6 días.
	const antes = (new Date(anio, mes, 1).getDay() + 6) % 7;
	const diasMes = new Date(anio, mes + 1, 0).getDate();
	const total = Math.ceil((antes + diasMes) / 7) * 7;
	return Array.from({ length: total }, (_, i) =>
		diaLocal(new Date(anio, mes, 1 - antes + i)),
	);
}

/** `dia` (AAAA-MM-DD) más `n` días, también negativos. */
export const sumarDias = (dia: string, n: number) => {
	const fecha = new Date(`${dia}T00:00`);
	fecha.setDate(fecha.getDate() + n);
	return diaLocal(fecha);
};

/** Días de `desde` a `hasta`; redondea porque un cambio de horario deja días de 23 o 25 h. */
export const diasEntre = (desde: string, hasta: string) =>
	Math.round(
		(new Date(`${hasta}T00:00`).getTime() -
			new Date(`${desde}T00:00`).getTime()) /
			86_400_000,
	);

type Fechas = { fechaInicio: string | null; fechaVencimiento: string | null };

/**
 * Fechas tras arrastrar `dias`: «ambos» mueve las que tenga (conserva la duración);
 * «inicio» o «fin» estiran ese extremo sin pasar del otro. Sin fechas, `null`.
 */
export function desplazarFechas(
	tarea: Fechas,
	dias: number,
	extremo: "ambos" | "inicio" | "fin",
): Fechas | null {
	const inicio = tarea.fechaInicio ?? tarea.fechaVencimiento;
	const fin = tarea.fechaVencimiento ?? tarea.fechaInicio;
	if (!inicio || !fin) return null;
	if (extremo === "ambos") {
		return {
			fechaInicio: tarea.fechaInicio && sumarDias(tarea.fechaInicio, dias),
			fechaVencimiento:
				tarea.fechaVencimiento && sumarDias(tarea.fechaVencimiento, dias),
		};
	}
	if (extremo === "inicio") {
		const nuevo = sumarDias(inicio, dias);
		return {
			fechaInicio: nuevo > fin ? fin : nuevo,
			fechaVencimiento: tarea.fechaVencimiento,
		};
	}
	const nuevo = sumarDias(fin, dias);
	return {
		fechaInicio: tarea.fechaInicio,
		fechaVencimiento: nuevo < inicio ? inicio : nuevo,
	};
}

/** Días de la línea de tiempo que contiene `dia`: su semana (lunes a domingo) o su mes. */
export function diasDelRango(dia: string, zoom: "semana" | "mes"): string[] {
	const fecha = new Date(`${dia}T00:00`);
	const desde =
		zoom === "semana"
			? sumarDias(dia, -((fecha.getDay() + 6) % 7))
			: diaLocal(new Date(fecha.getFullYear(), fecha.getMonth(), 1));
	const total =
		zoom === "semana"
			? 7
			: new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0).getDate();
	return Array.from({ length: total }, (_, i) => sumarDias(desde, i));
}
