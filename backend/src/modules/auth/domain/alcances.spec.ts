import { describe, expect, it } from "bun:test";
import { permiteAlcance } from "./alcances";

describe("permiteAlcance", () => {
	const lectura = ["tareas:leer"];

	it("leer deja los GET de su área y nada más", () => {
		expect(permiteAlcance(lectura, "GET", "/api/tareas/pendientes")).toBe(true);
		expect(permiteAlcance(lectura, "PUT", "/api/tareas/3")).toBe(false);
		expect(permiteAlcance(lectura, "GET", "/api/notas")).toBe(false);
	});

	it("vincular tickets con tareas pide el alcance de tareas (no tickets ni organizaciones)", () => {
		const ruta = "/api/organizaciones/1/tickets/2/tareas/convertir";
		expect(permiteAlcance(["organizaciones:escribir"], "POST", ruta)).toBe(
			false,
		);
		expect(permiteAlcance(["tickets:escribir"], "POST", ruta)).toBe(false);
		expect(permiteAlcance(["tareas:escribir"], "POST", ruta)).toBe(true);
	});

	it("releases tiene su propio alcance separado de organizaciones", () => {
		const ruta = "/api/organizaciones/1/proyectos/2/releases";
		const artefacto = `${ruta}/5/artefactos`;
		expect(permiteAlcance(["organizaciones:escribir"], "GET", ruta)).toBe(
			false,
		);
		expect(permiteAlcance(["organizaciones:escribir"], "POST", artefacto)).toBe(
			false,
		);
		expect(permiteAlcance(["releases:leer"], "GET", ruta)).toBe(true);
		expect(permiteAlcance(["releases:leer"], "POST", ruta)).toBe(false);
		expect(permiteAlcance(["releases:escribir"], "GET", ruta)).toBe(true);
		expect(permiteAlcance(["releases:escribir"], "POST", artefacto)).toBe(true);
		expect(
			permiteAlcance(["releases:escribir"], "DELETE", `${artefacto}/9`),
		).toBe(true);
	});

	it("tickets tiene su propio alcance separado de organizaciones", () => {
		for (const r of [
			"/api/tickets/accesos",
			"/api/organizaciones/1/categorias-ticket/2",
		]) {
			expect(permiteAlcance(["tickets:leer"], "GET", r)).toBe(true);
			expect(permiteAlcance(["organizaciones:escribir"], "GET", r)).toBe(false);
		}
		const ruta = "/api/organizaciones/1/tickets";
		const mensajes = `${ruta}/4/mensajes`;
		expect(permiteAlcance(["organizaciones:escribir"], "GET", ruta)).toBe(
			false,
		);
		expect(permiteAlcance(["tickets:leer"], "GET", ruta)).toBe(true);
		expect(permiteAlcance(["tickets:leer"], "POST", mensajes)).toBe(false);
		expect(permiteAlcance(["tickets:escribir"], "GET", `${ruta}/4`)).toBe(true);
		expect(permiteAlcance(["tickets:escribir"], "POST", mensajes)).toBe(true);
	});

	it("búsqueda global y métricas son alcances de solo lectura independientes", () => {
		expect(permiteAlcance(["tareas:leer"], "GET", "/api/busqueda")).toBe(false);
		expect(permiteAlcance(["busqueda:leer"], "GET", "/api/busqueda")).toBe(
			true,
		);
		expect(permiteAlcance(["busqueda:leer"], "POST", "/api/busqueda")).toBe(
			false,
		);

		expect(permiteAlcance(["tareas:leer"], "GET", "/api/tareas/metricas")).toBe(
			false,
		);
		expect(
			permiteAlcance(["tareas:escribir"], "GET", "/api/tareas/estadisticas"),
		).toBe(false);
		expect(
			permiteAlcance(["metricas:leer"], "GET", "/api/tareas/metricas"),
		).toBe(true);
		expect(
			permiteAlcance(["metricas:leer"], "GET", "/api/tareas/estadisticas"),
		).toBe(true);
		expect(
			permiteAlcance(["metricas:leer"], "POST", "/api/tareas/metricas"),
		).toBe(false);
	});

	it("escribir incluye leer", () => {
		const escritura = ["notas:escribir"];
		expect(permiteAlcance(escritura, "GET", "/api/notas/1")).toBe(true);
		expect(permiteAlcance(escritura, "DELETE", "/api/carpetas/2")).toBe(true);
	});

	it("las subrutas de organización van a su área, no a organizaciones", () => {
		expect(
			permiteAlcance(lectura, "GET", "/api/organizaciones/1/plantillas"),
		).toBe(true);
		expect(permiteAlcance(lectura, "GET", "/api/organizaciones/1")).toBe(false);
		expect(
			permiteAlcance(
				["organizaciones:leer"],
				"GET",
				"/api/organizaciones/1/proyectos",
			),
		).toBe(true);
	});

	it("niega lo que no es de ningún área y no limita fuera de /api", () => {
		expect(permiteAlcance(lectura, "GET", "/api/usuarios")).toBe(false);
		expect(permiteAlcance(lectura, "GET", "/api/tareasx")).toBe(false);
		expect(permiteAlcance(lectura, "POST", "/mcp")).toBe(true);
		expect(
			permiteAlcance(["recordatorios:leer"], "GET", "/api/recordatorios"),
		).toBe(true);
		expect(
			permiteAlcance(["recordatorios:leer"], "POST", "/api/recordatorios"),
		).toBe(false);
		expect(
			permiteAlcance(
				["recordatorios:escribir"],
				"POST",
				"/api/recordatorios/1/pausar",
			),
		).toBe(true);
	});
});
