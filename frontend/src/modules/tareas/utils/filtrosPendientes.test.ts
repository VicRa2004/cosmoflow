import { describe, expect, it } from "vitest";
import {
	contarFiltrosActivos,
	filtrosPendientesAParams,
	filtrosPendientesVacios,
	parsearDestinoPendientes,
} from "./filtrosPendientes";

describe("filtrosPendientes", () => {
	// Miércoles 2026-11-18
	const hoy = new Date(2026, 10, 18, 12, 0, 0);

	it("devuelve objeto vacío cuando no hay filtros activos", () => {
		const vacios = filtrosPendientesVacios();
		expect(filtrosPendientesAParams(vacios, hoy)).toEqual({});
		expect(contarFiltrosActivos(vacios)).toBe(0);
	});

	it("traduce los presets de vencimiento a fechas locales", () => {
		const base = filtrosPendientesVacios();

		expect(
			filtrosPendientesAParams({ ...base, vencimiento: "vencidas" }, hoy),
		).toEqual({ venceHasta: "2026-11-17" });

		expect(
			filtrosPendientesAParams({ ...base, vencimiento: "hoy" }, hoy),
		).toEqual({ venceDesde: "2026-11-18", venceHasta: "2026-11-18" });

		expect(
			filtrosPendientesAParams({ ...base, vencimiento: "semana" }, hoy),
		).toEqual({ venceDesde: "2026-11-16", venceHasta: "2026-11-22" });

		expect(
			filtrosPendientesAParams({ ...base, vencimiento: "sin_fecha" }, hoy),
		).toEqual({ sinFecha: true });
	});

	it("maneja rango personalizado abierto, cerrado e invertido", () => {
		const base = filtrosPendientesVacios();

		expect(
			filtrosPendientesAParams(
				{ ...base, vencimiento: "rango", venceDesde: "2026-11-01" },
				hoy,
			),
		).toEqual({ venceDesde: "2026-11-01" });

		expect(
			filtrosPendientesAParams(
				{
					...base,
					vencimiento: "rango",
					venceDesde: "2026-11-10",
					venceHasta: "2026-11-20",
				},
				hoy,
			),
		).toEqual({ venceDesde: "2026-11-10", venceHasta: "2026-11-20" });

		expect(
			filtrosPendientesAParams(
				{
					...base,
					vencimiento: "rango",
					venceDesde: "2026-11-20",
					venceHasta: "2026-11-10",
				},
				hoy,
			),
		).toEqual({ venceDesde: "2026-11-20", venceHasta: "2026-11-20" });
	});

	it("parsea destino y combina todos los filtros", () => {
		expect(parsearDestinoPendientes("o:3")).toEqual({
			organizacionId: 3,
			tipoDestino: "organizacion",
		});
		expect(parsearDestinoPendientes("e:3:7")).toEqual({
			organizacionId: 3,
			equipoId: 7,
			tipoDestino: "equipo",
		});
		expect(parsearDestinoPendientes("p:3:9")).toEqual({
			organizacionId: 3,
			proyectoId: 9,
			tipoDestino: "proyecto",
		});
		expect(parsearDestinoPendientes("invalido")).toBeNull();

		const combinados = {
			vencimiento: "hoy" as const,
			venceDesde: "",
			venceHasta: "",
			tipo: "proyecto" as const,
			destino: "p:3:9",
			prioridad: "alta" as const,
			estado: "en_progreso" as const,
			tagId: "12",
		};
		expect(filtrosPendientesAParams(combinados, hoy)).toEqual({
			venceDesde: "2026-11-18",
			venceHasta: "2026-11-18",
			tipo: "proyecto",
			proyectoId: 9,
			prioridad: "alta",
			estado: "en_progreso",
			tagId: 12,
		});
		expect(contarFiltrosActivos(combinados)).toBe(6);
	});
});
