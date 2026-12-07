import { describe, expect, it, mock } from "bun:test";
import { Equipo } from "../../domain/Equipo";
import { TareasEquipoService } from "./TareasEquipoService";

const LIDER = 1;
const MIEMBRO = 2; // ni líder ni delegado
const FUERA = 3; // de la organización, no del equipo

const preparar = (permisosFuera: string[] | null) => {
	const equipo = {
		getOrganizacionId: () => 10,
		getMiembros: () => [{ usuarioId: LIDER }, { usuarioId: MIEMBRO }],
		puedeCrearTareas: (id: number) => id === LIDER,
	} as unknown as Equipo;
	const repo = { buscarSoloPorId: mock(async () => equipo) };
	const acceso = {
		permisosDe: mock(async (usuarioId: number) =>
			usuarioId === FUERA ? permisosFuera : [],
		),
	};
	return new TareasEquipoService(repo as never, acceso as never);
};

describe("TareasEquipoService", () => {
	it("el líder crea y asigna", async () => {
		expect(await preparar(null).contexto(LIDER, 5)).toMatchObject({
			puedeCrear: true,
		});
	});

	it("un miembro sin permiso solo ve", async () => {
		expect(await preparar(null).contexto(MIEMBRO, 5)).toMatchObject({
			puedeCrear: false,
			puedeAsignar: false,
		});
	});

	it("con `tareas:asignar` reasigna sin ser del equipo, pero no crea", async () => {
		expect(await preparar(["tareas:asignar"]).contexto(FUERA, 5)).toMatchObject(
			{ miembroIds: [LIDER, MIEMBRO], puedeCrear: false, puedeAsignar: true },
		);
	});

	it("sin el permiso, fuera del equipo no existe", async () => {
		expect(await preparar([]).contexto(FUERA, 5)).toBeNull();
		expect(await preparar(null).contexto(FUERA, 5)).toBeNull();
	});
});
