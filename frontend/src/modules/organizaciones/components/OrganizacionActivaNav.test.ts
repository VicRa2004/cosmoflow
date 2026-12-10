import { describe, expect, it } from "vitest";
import type { ProyectoDto } from "@/modules/proyectos/api/proyectosApi";
import { seleccionarProyectosFijados } from "./OrganizacionActivaNav";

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

describe("seleccionarProyectosFijados", () => {
	it("devuelve únicamente los proyectos fijados en su orden, ignora no fijados y respeta el máximo de 5", () => {
		const proyectos = [
			crearProyecto(1),
			crearProyecto(2),
			crearProyecto(3),
			crearProyecto(4),
			crearProyecto(5),
			crearProyecto(6),
			crearProyecto(7, "terminado"),
		];

		const resultado = seleccionarProyectosFijados(
			proyectos,
			[7, 2, 5, 1, 6, 3],
		);
		expect(resultado.map((p) => p.id)).toEqual([7, 2, 5, 1, 6]);
	});
});
