import { describe, expect, it } from "vitest";
import type { ProyectoDto } from "@/modules/proyectos/api/proyectosApi";
import { ordenarProyectosSidebar } from "./OrganizacionActivaNav";

function crearProyecto(
	id: number,
	estado: ProyectoDto["estado"] = "activo",
): ProyectoDto {
	return {
		id,
		nombre: `Proyecto ${id}`,
		descripcion: "",
		estado,
		color: null,
		fechaInicio: null,
		fechaFin: null,
		progreso: { tareas: 0, completadas: 0 },
		equipoIds: [],
		integranteIds: [],
	};
}

describe("ordenarProyectosSidebar", () => {
	it("coloca los fijados primero en su orden, luego los activos/en pausa y al final los terminados", () => {
		const proyectos = [
			crearProyecto(1, "terminado"),
			crearProyecto(2, "activo"),
			crearProyecto(3, "en_pausa"),
			crearProyecto(4, "terminado"),
			crearProyecto(5, "activo"),
		];

		const resultado = ordenarProyectosSidebar(proyectos, [4, 2]);
		expect(resultado.map((p) => p.id)).toEqual([4, 2, 3, 5, 1]);
	});
});
