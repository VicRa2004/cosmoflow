import { describe, expect, it } from "bun:test";
import {
	aplicarCambiosLista,
	compactarPaginaTareas,
	compactarTarea,
	puedeRegistrar,
} from "./comun";

describe("puedeRegistrar", () => {
	it("debería permitir todas las herramientas cuando el token tiene acceso completo y no es solo cliente", () => {
		const ctx = { alcances: null, soloCliente: false };
		expect(
			puedeRegistrar(ctx, {
				rutas: [["POST", "/api/organizaciones/1/proyectos"]],
				soloInterno: true,
			}),
		).toBe(true);
	});

	it("debería ocultar herramientas internas cuando el usuario es solo cliente de soporte", () => {
		const ctx = { alcances: null, soloCliente: true };
		expect(
			puedeRegistrar(ctx, {
				rutas: [["GET", "/api/organizaciones"]],
				soloInterno: true,
			}),
		).toBe(false);
		expect(
			puedeRegistrar(ctx, {
				rutas: [["GET", "/api/tareas"]],
			}),
		).toBe(true);
	});

	it("debería filtrar herramientas según los alcances del token", () => {
		const soloLecturaTareas = {
			alcances: ["tareas:leer"] as const,
			soloCliente: false,
		};
		expect(
			puedeRegistrar(soloLecturaTareas, {
				rutas: [["GET", "/api/tareas/pendientes"]],
			}),
		).toBe(true);
		expect(
			puedeRegistrar(soloLecturaTareas, {
				rutas: [["POST", "/api/tareas"]],
			}),
		).toBe(false);
		expect(
			puedeRegistrar(soloLecturaTareas, {
				rutas: [["GET", "/api/notas"]],
			}),
		).toBe(false);
		expect(
			puedeRegistrar(soloLecturaTareas, {
				rutas: [["GET", "/api/busqueda"]],
			}),
		).toBe(false);
		expect(
			puedeRegistrar(
				{ alcances: ["busqueda:leer"], soloCliente: false },
				{ rutas: [["GET", "/api/busqueda"]] },
			),
		).toBe(true);
		expect(
			puedeRegistrar(
				{ alcances: ["releases:escribir"], soloCliente: false },
				{ rutas: [["POST", "/api/organizaciones/1/proyectos/1/releases"]] },
			),
		).toBe(true);
		expect(
			puedeRegistrar(
				{ alcances: ["organizaciones:escribir"], soloCliente: false },
				{ rutas: [["POST", "/api/organizaciones/1/proyectos/1/releases"]] },
			),
		).toBe(false);
		expect(
			puedeRegistrar(
				{ alcances: ["metricas:leer"], soloCliente: false },
				{ rutas: [["GET", "/api/tareas/metricas"]] },
			),
		).toBe(true);
	});

	it("debería soportar requiereAlguno para herramientas compartidas entre tareas y notas", () => {
		const soloNotas = {
			alcances: ["notas:escribir"] as const,
			soloCliente: false,
		};
		const acceso = {
			rutas: [
				["PUT", "/api/tareas/1"],
				["PUT", "/api/notas/1"],
			] as const,
			requiereAlguno: true,
		};
		expect(puedeRegistrar(soloNotas, acceso)).toBe(true);
		expect(
			puedeRegistrar(
				{ alcances: ["recordatorios:leer"], soloCliente: false },
				acceso,
			),
		).toBe(false);
	});
});

describe("compactarTarea y compactarPaginaTareas", () => {
	it("debería omitir contenido conservando el resto de metadatos", () => {
		const tarea = {
			id: 7,
			titulo: "Probar compacto",
			contenido: "Texto largo en Markdown",
			estado: "pendiente",
			bloqueada: false,
		};
		expect(compactarTarea(tarea)).toEqual({
			id: 7,
			titulo: "Probar compacto",
			estado: "pendiente",
			bloqueada: false,
		});
		expect(
			compactarPaginaTareas({
				datos: [tarea],
				pagina: 1,
				totalElementos: 1,
				totalPaginas: 1,
			}),
		).toEqual({
			datos: [
				{
					id: 7,
					titulo: "Probar compacto",
					estado: "pendiente",
					bloqueada: false,
				},
			],
			pagina: 1,
			totalElementos: 1,
			totalPaginas: 1,
		});
	});
});

describe("aplicarCambiosLista", () => {
	it("debería añadir y quitar elementos preservando los existentes sin duplicar", () => {
		expect(aplicarCambiosLista([1, 2, 3], [3, 4], [2])).toEqual([1, 3, 4]);
		expect(aplicarCambiosLista([], [5, 5, 6], [])).toEqual([5, 6]);
		expect(aplicarCambiosLista([1, 2], [2], [2])).toEqual([1]);
	});
});
