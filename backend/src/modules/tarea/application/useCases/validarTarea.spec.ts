import { describe, expect, it } from "bun:test";
import type { TareaRepository } from "../../domain/repository/TareaRepository";
import { type DatosTarea, Tarea } from "../../domain/Tarea";
import { validarTarea } from "./validarTarea";

const USUARIO = 7;

const tarea = (
	id: number,
	datos: Partial<DatosTarea> = {},
	usuarioId = USUARIO,
) =>
	Tarea.reconstituir(
		id,
		usuarioId,
		Tarea.crear(usuarioId, { titulo: `T${id}`, ...datos }).getDatos(),
	);

const repoCon = (...tareas: Tarea[]) =>
	({
		buscarPorId: async (id: number) =>
			tareas.find((t) => t.getId() === id) ?? null,
	}) as unknown as TareaRepository;

/** Edita `t` con `cambios` y valida como lo hace `ActualizarTareaUseCase`. */
const editar = (
	repo: TareaRepository,
	t: Tarea,
	cambios: Partial<DatosTarea>,
) => {
	const antes = t.getDatos();
	t.actualizar(cambios);
	return validarTarea(repo, t, null, antes);
};

describe("validarTarea · dependencias (#229)", () => {
	it("con 3 dependencias no empieza hasta resolverlas todas", async () => {
		const [a, b, c] = [tarea(1), tarea(2), tarea(3)];
		const repo = repoCon(a, b, c);
		const hija = () => tarea(4, { dependeDeIds: [1, 2, 3] });

		await expect(
			editar(repo, hija(), { estado: "en_progreso" }),
		).rejects.toThrow("Primero hay que completar «T1» y 2 más");
		a.actualizar({ estado: "completada" });
		b.actualizar({ estado: "cancelada" });
		await expect(
			editar(repo, hija(), { estado: "completada" }),
		).rejects.toThrow("Primero hay que completar «T3»");
		c.actualizar({ estado: "completada" });
		await editar(repo, hija(), { estado: "completada" });
		// Reabrir una dependencia vuelve a bloquear.
		c.actualizar({ estado: "pendiente" });
		await expect(
			editar(repo, hija(), { estado: "en_progreso" }),
		).rejects.toThrow("«T3»");
	});

	it("una tarea nueva ya empezada también respeta sus dependencias", async () => {
		const nueva = Tarea.crear(USUARIO, {
			titulo: "Nueva",
			dependeDeIds: [1],
			estado: "completada",
		});
		await expect(validarTarea(repoCon(tarea(1)), nueva, null)).rejects.toThrow(
			"Primero hay que completar",
		);
	});

	it("una dependencia en la papelera ya no bloquea", async () => {
		// `buscarPorId` no devuelve las borradas.
		await editar(repoCon(), tarea(2, { dependeDeIds: [1] }), {
			estado: "en_progreso",
		});
	});

	it("rechaza autodependencia y tareas de otro sitio", async () => {
		const ajena = tarea(3, {}, USUARIO + 1);
		const repo = repoCon(tarea(1), ajena);

		await expect(
			editar(repo, tarea(2), { dependeDeIds: [1, 2] }),
		).rejects.toThrow("no puede depender de sí misma");
		await expect(
			editar(repo, tarea(2), { dependeDeIds: [1, 3] }),
		).rejects.toThrow("mismo sitio");
		await expect(
			editar(repo, tarea(2), { dependeDeIds: [99] }),
		).rejects.toThrow("mismo sitio");
	});

	it("rechaza ciclos directos e indirectos nombrando sus tareas", async () => {
		const a = tarea(1, { dependeDeIds: [2] });
		const b = tarea(2, { dependeDeIds: [3] });
		const c = tarea(3);
		const repo = repoCon(a, b, c);

		await expect(
			editar(repo, tarea(2), { dependeDeIds: [3, 1] }),
		).rejects.toThrow("Dependencia circular: «T2» → «T1» → «T2»");
		await expect(editar(repo, c, { dependeDeIds: [1] })).rejects.toThrow(
			"Dependencia circular: «T3» → «T1» → «T2» → «T3»",
		);
	});

	it("quita duplicados y pone un tope", () => {
		expect(tarea(2, { dependeDeIds: [1, 1] }).getDatos().dependeDeIds).toEqual([
			1,
		]);
		expect(() =>
			tarea(2, { dependeDeIds: Array.from({ length: 51 }, (_, i) => i + 10) }),
		).toThrow("como mucho de 50");
	});

	it("editar otra cosa de una tarea ya empezada no exige sus dependencias", async () => {
		const repo = repoCon(tarea(1));
		await editar(repo, tarea(2, { dependeDeIds: [1], estado: "en_progreso" }), {
			titulo: "Otro",
		});
	});
});
