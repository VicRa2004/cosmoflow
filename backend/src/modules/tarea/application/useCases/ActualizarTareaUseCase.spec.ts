import { describe, expect, it, mock } from "bun:test";
import { ConflictoVersionError } from "@/core/shared/domain/error/ConflictoVersionError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import { SinPermisoTareasError } from "../../domain/error/SinPermisoTareasError";
import { TagsAjenosError } from "../../domain/error/TagsAjenosError";
import { TareaNoEncontradaError } from "../../domain/error/TareaNoEncontradaError";
import { Tarea } from "../../domain/Tarea";
import { ContextosTarea } from "../services/ContextosTarea";
import { ActualizarTareaUseCase } from "./ActualizarTareaUseCase";

const USUARIO = 7;
const OTRO = 8;

const personal = () =>
	Tarea.reconstituir(
		1,
		USUARIO,
		Tarea.crear(USUARIO, { titulo: "Demo" }).getDatos(),
	);
const deEquipo = () =>
	Tarea.reconstituir(
		1,
		OTRO,
		Tarea.crear(OTRO, { titulo: "Demo" }).getDatos(),
		{ organizacionId: 10, equipoId: 5, proyectoId: null },
	);

const preparar = (
	tarea: Tarea | null,
	{
		tagsValidos = true,
		puedeCrear = true,
		puedeAsignar = false,
		esMiembro = true,
	} = {},
) => {
	const repo = {
		buscarPorId: mock(async () => tarea),
		sonTagsDe: mock(async () => tagsValidos),
		crear: mock(async (t: Tarea) =>
			Tarea.reconstituir(
				99,
				t.getUsuarioId(),
				t.getDatos(),
				t.getUbicacion(),
				[...t.getResponsableIds()],
				[...t.getMencionIds()],
				false,
				{ ...t.getAsignadoPor() },
			),
		),
		actualizar: mock(async (t: Tarea) => t),
	};
	const equipos = {
		contexto: mock(async () =>
			esMiembro
				? {
						organizacionId: 10,
						miembroIds: [USUARIO, OTRO],
						puedeCrear,
						puedeAsignar,
					}
				: null,
		),
	};
	const eventBus = { publish: mock(), publishAll: mock(async () => {}) };
	const uow = { ejecutar: <T>(fn: () => Promise<T>) => fn() };
	return {
		repo,
		eventBus,
		useCase: new ActualizarTareaUseCase(
			repo as never,
			new ContextosTarea(
				equipos,
				{ contexto: mock(async () => null) },
				{ contexto: mock(async () => null) },
			),
			eventBus,
			uow,
		),
	};
};

describe("ActualizarTareaUseCase", () => {
	it("publica los responsables nuevos y el cambio de estado", async () => {
		const tarea = Tarea.reconstituir(
			1,
			OTRO,
			deEquipo().getDatos(),
			deEquipo().getUbicacion(),
			[OTRO],
		);
		const { useCase, eventBus } = preparar(tarea);
		await useCase.ejecutar(USUARIO, 1, {
			estado: "completada",
			responsableIds: [OTRO, USUARIO],
		});
		expect(eventBus.publishAll).toHaveBeenCalledWith([
			expect.objectContaining({
				eventName: "tarea.responsablesAsignados",
				data: { tareaId: 1, usuarioIds: [USUARIO] },
			}),
			expect.objectContaining({
				eventName: "tarea.estadoCambiado",
				data: {
					tareaId: 1,
					creadorId: OTRO,
					revisorIds: [USUARIO],
					anterior: "pendiente",
					nuevo: "completada",
				},
			}),
		]);
	});

	it("actualiza solo los campos enviados", async () => {
		const { useCase } = preparar(personal());
		const dto = await useCase.ejecutar(USUARIO, 1, { estado: "completada" });
		expect(dto).toMatchObject({ titulo: "Demo", estado: "completada" });
	});

	it("rechaza tags que no son del usuario", async () => {
		const { repo, useCase } = preparar(personal(), { tagsValidos: false });
		await expect(useCase.ejecutar(USUARIO, 1, { tagIds: [3] })).rejects.toThrow(
			TagsAjenosError,
		);
		expect(repo.actualizar).not.toHaveBeenCalled();
	});

	it("la personal de otro usuario no existe para quien pide", async () => {
		const { useCase } = preparar(personal());
		await expect(useCase.ejecutar(OTRO, 1, { titulo: "x" })).rejects.toThrow(
			TareaNoEncontradaError,
		);
	});

	it("lanza TareaNoEncontradaError si no existe", async () => {
		const { repo, useCase } = preparar(null);
		await expect(
			useCase.ejecutar(USUARIO, 999, { titulo: "x" }),
		).rejects.toThrow(TareaNoEncontradaError);
		expect(repo.actualizar).not.toHaveBeenCalled();
	});

	it("un miembro del equipo la edita aunque no la creó", async () => {
		const { useCase } = preparar(deEquipo(), { puedeCrear: false });
		const dto = await useCase.ejecutar(USUARIO, 1, { estado: "en_progreso" });
		expect(dto.estado).toBe("en_progreso");
	});

	it("cambiar responsables exige ser líder o delegado (RN-22)", async () => {
		const { useCase } = preparar(deEquipo(), { puedeCrear: false });
		await expect(
			useCase.ejecutar(USUARIO, 1, { responsableIds: [USUARIO] }),
		).rejects.toThrow(SinPermisoTareasError);
	});

	it("con `tareas:asignar` reasigna aunque no pueda crear", async () => {
		const { useCase } = preparar(deEquipo(), {
			puedeCrear: false,
			puedeAsignar: true,
		});
		const dto = await useCase.ejecutar(USUARIO, 1, { responsableIds: [OTRO] });
		expect(dto.responsableIds).toEqual([OTRO]);
	});

	it("quien ya no es miembro del equipo no la ve", async () => {
		const { useCase } = preparar(deEquipo(), { esMiembro: false });
		await expect(useCase.ejecutar(USUARIO, 1, { titulo: "x" })).rejects.toThrow(
			TareaNoEncontradaError,
		);
	});

	it("al completar una tarea recurrente crea la siguiente con fechas desplazadas y subtareas reiniciadas", async () => {
		const recurrente = Tarea.reconstituir(
			1,
			USUARIO,
			Tarea.crear(USUARIO, {
				titulo: "Backup",
				fechaVencimiento: "2026-11-20",
				recurrencia: "semanal",
				subtareas: [{ titulo: "Verificar logs", completada: true }],
			}).getDatos(),
		);
		const { repo, useCase, eventBus } = preparar(recurrente);

		await useCase.ejecutar(USUARIO, 1, { estado: "completada" });

		expect(repo.crear).toHaveBeenCalledTimes(1);
		const creada = (repo.crear.mock.calls[0] as unknown as [Tarea])[0];
		expect(creada.getDatos()).toMatchObject({
			titulo: "Backup",
			estado: "pendiente",
			fechaVencimiento: "2026-11-27",
			recurrencia: "semanal",
			subtareas: [{ titulo: "Verificar logs", completada: false }],
		});
		expect(eventBus.publishAll).toHaveBeenCalledTimes(2);
	});

	it("no crea otra ocurrencia si la tarea recurrente ya estaba completada", async () => {
		const completada = Tarea.reconstituir(
			1,
			USUARIO,
			Tarea.crear(USUARIO, {
				titulo: "Backup",
				estado: "completada",
				recurrencia: "diaria",
			}).getDatos(),
		);
		const { repo, useCase } = preparar(completada);

		await useCase.ejecutar(USUARIO, 1, { titulo: "Backup editado" });

		expect(repo.crear).not.toHaveBeenCalled();
	});

	it("lanza ConflictoVersionError (409) con el estado vigente si versionEsperada no coincide", async () => {
		const tareaV3 = Tarea.reconstituir(
			1,
			USUARIO,
			Tarea.crear(USUARIO, { titulo: "Vigente" }).getDatos(),
			undefined,
			[],
			[],
			[],
			{},
			3,
		);
		const { repo, useCase } = preparar(tareaV3);

		let capturado: unknown;
		try {
			await useCase.ejecutar(USUARIO, 1, {
				titulo: "Obsoleto",
				versionEsperada: 2,
			});
		} catch (e) {
			capturado = e;
		}

		expect(capturado).toBeInstanceOf(ConflictoVersionError);
		const err = capturado as ConflictoVersionError;
		expect(err.code).toBe(409);
		expect(err.codigo).toBe(CODIGOS_ERROR.CONFLICTO_VERSION);
		expect(err.detalles).toMatchObject({
			versionEsperada: 2,
			versionActual: 3,
			actual: { id: 1, titulo: "Vigente", version: 3 },
		});
		expect(repo.actualizar).not.toHaveBeenCalled();
	});
});
