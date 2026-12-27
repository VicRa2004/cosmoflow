import { describe, expect, it, mock } from "bun:test";
import { ConflictoVersionError } from "@/core/shared/domain/error/ConflictoVersionError";
import { CODIGOS_ERROR } from "@/core/shared/domain/error/codigosError";
import { CifradoSoloPersonalError } from "../../domain/error/CifradoSoloPersonalError";
import { FaltaContenidoError } from "../../domain/error/FaltaContenidoError";
import { NotaCifradaError } from "../../domain/error/NotaCifradaError";
import { CarpetaInvalidaError } from "../../domain/error/CarpetaInvalidaError";
import { NotaNoEncontradaError } from "../../domain/error/NotaNoEncontradaError";
import { TagsAjenosError } from "../../domain/error/TagsAjenosError";
import { Nota } from "../../domain/Nota";
import { HistorialNota } from "../services/HistorialNota";
import { ProyectosNota } from "../services/ProyectosNota";
import { ActualizarNotaUseCase } from "./ActualizarNotaUseCase";

const USUARIO = 7;

const preparar = (nota: Nota | null, tagsValidos = true) => {
	const repo = {
		buscarPorId: mock(async () => nota),
		sonTagsDe: mock(async () => tagsValidos),
		esCarpetaDe: mock(async () => false),
		actualizar: mock(async (n: Nota) => n),
		bloquear: mock(async () => {}),
	};
	const versiones = {
		ultimaGuardada: mock(async () => null),
		guardar: mock(async () => {}),
		eliminarTodas: mock(async () => {}),
	};
	const eventBus = {
		publish: mock(async () => {}),
		publishAll: mock(async () => {}),
	};
	return {
		repo,
		versiones,
		eventBus,
		useCase: new ActualizarNotaUseCase(
			repo as never,
			new ProyectosNota(repo as never, { contexto: mock(async () => null) }),
			new HistorialNota(versiones as never),
			eventBus,
			{ ejecutar: (trabajo) => trabajo() },
		),
	};
};

const existente = () =>
	Nota.reconstituir(
		1,
		USUARIO,
		{ titulo: "Demo", contenido: "x", tagIds: [], carpetaId: null },
		new Date(),
	);

describe("ActualizarNotaUseCase", () => {
	it("actualiza solo los campos enviados", async () => {
		const { useCase, eventBus } = preparar(existente());
		const dto = await useCase.ejecutar(USUARIO, 1, { titulo: "Nuevo" });
		expect(dto).toMatchObject({ titulo: "Nuevo", contenido: "x" });
		expect(eventBus.publish).toHaveBeenCalledWith(
			expect.objectContaining({
				eventName: "nota.actualizada",
				data: { notaId: 1, usuarioId: USUARIO, organizacionId: null },
			}),
		);
	});

	it("rechaza tags que no son del usuario", async () => {
		const { useCase, repo } = preparar(existente(), false);
		await expect(useCase.ejecutar(USUARIO, 1, { tagIds: [3] })).rejects.toThrow(
			TagsAjenosError,
		);
		expect(repo.actualizar).not.toHaveBeenCalled();
	});

	it("rechaza mover la nota a una carpeta de otro ámbito", async () => {
		const { useCase, repo } = preparar(existente());
		await expect(
			useCase.ejecutar(USUARIO, 1, { carpetaId: 9 }),
		).rejects.toThrow(CarpetaInvalidaError);
		expect(repo.esCarpetaDe).toHaveBeenCalledWith({ usuarioId: USUARIO }, 9);
		expect(repo.actualizar).not.toHaveBeenCalled();
	});

	it("lanza NotaNoEncontradaError si no existe o es de otro usuario", async () => {
		await expect(
			preparar(null).useCase.ejecutar(USUARIO, 1, { titulo: "x" }),
		).rejects.toThrow(NotaNoEncontradaError);
		await expect(
			preparar(existente()).useCase.ejecutar(8, 1, { titulo: "x" }),
		).rejects.toThrow(NotaNoEncontradaError);
	});

	it("lanza ConflictoVersionError (409) con la nota vigente si versionEsperada no coincide", async () => {
		const notaV4 = Nota.reconstituir(
			1,
			USUARIO,
			{ titulo: "Actual", contenido: "cuerpo", tagIds: [], carpetaId: null },
			new Date(),
			null,
			new Date(),
			4,
		);
		const { useCase, repo } = preparar(notaV4);

		let capturado: unknown;
		try {
			await useCase.ejecutar(USUARIO, 1, {
				titulo: "Viejo",
				versionEsperada: 3,
			});
		} catch (e) {
			capturado = e;
		}

		expect(capturado).toBeInstanceOf(ConflictoVersionError);
		const err = capturado as ConflictoVersionError;
		expect(err.code).toBe(409);
		expect(err.codigo).toBe(CODIGOS_ERROR.CONFLICTO_VERSION);
		expect(err.detalles).toMatchObject({
			versionEsperada: 3,
			versionActual: 4,
			actual: { id: 1, titulo: "Actual", version: 4 },
		});
		expect(repo.actualizar).not.toHaveBeenCalled();
	});
});

const sobre = {
	v: 1 as const,
	alg: "A256GCM" as const,
	kdf: { alg: "argon2id" as const, m: 65536, t: 3, p: 1, salt: "c2FsdA==" },
	nonce: "bm9uY2U=",
	datos: "ZGF0b3M=",
};

const cifrada = () =>
	Nota.reconstituir(
		1,
		USUARIO,
		{ titulo: "Demo", contenido: "", sobre, tagIds: [], carpetaId: null },
		new Date(),
	);

describe("ActualizarNotaUseCase con notas cifradas", () => {
	it("al cifrar vacía el contenido y borra las versiones en claro", async () => {
		const { useCase, versiones, repo } = preparar(existente());
		const dto = await useCase.ejecutar(USUARIO, 1, { sobre, contenido: "" });
		expect(dto).toMatchObject({ contenido: "", sobre, isCifrada: true });
		expect(repo.bloquear).toHaveBeenCalledWith(1);
		expect(versiones.eliminarTodas).toHaveBeenCalledWith(1);
	});

	it("409 si llega contenido sin quitar el cifrado", async () => {
		const { useCase, repo } = preparar(cifrada());
		for (const dto of [
			{ contenido: "pisada" },
			{ contenido: "pisada", sobre },
		]) {
			await expect(useCase.ejecutar(USUARIO, 1, dto)).rejects.toThrow(
				NotaCifradaError,
			);
		}
		expect(repo.actualizar).not.toHaveBeenCalled();
	});

	it("deja cambiar lo demás sin guardar versiones", async () => {
		const { useCase, versiones } = preparar(cifrada());
		const dto = await useCase.ejecutar(USUARIO, 1, {
			titulo: "Otro",
			isFijada: true,
			contenido: "",
		});
		expect(dto).toMatchObject({ titulo: "Otro", sobre });
		expect(versiones.guardar).not.toHaveBeenCalled();
	});

	it("quita el cifrado solo con el contenido en claro", async () => {
		await expect(
			preparar(cifrada()).useCase.ejecutar(USUARIO, 1, { sobre: null }),
		).rejects.toThrow(FaltaContenidoError);
		const dto = await preparar(cifrada()).useCase.ejecutar(USUARIO, 1, {
			sobre: null,
			contenido: "en claro",
		});
		expect(dto).toMatchObject({ contenido: "en claro", isCifrada: false });
	});

	it("no cifra notas de proyecto", () => {
		const proyecto = { organizacionId: 1, proyectoId: 2 };
		expect(() => Nota.crear(USUARIO, { titulo: "x", sobre }, proyecto)).toThrow(
			CifradoSoloPersonalError,
		);
		expect(() =>
			Nota.crear(USUARIO, { titulo: "x" }, proyecto).actualizar({ sobre }),
		).toThrow(CifradoSoloPersonalError);
		expect(() =>
			Nota.crear(USUARIO, { titulo: "x", contenido: "y", sobre }),
		).toThrow(NotaCifradaError);
	});
});
