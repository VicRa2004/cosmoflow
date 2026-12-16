import { describe, expect, it } from "bun:test";
import { ReleaseDuplicadoError } from "../../domain/error/ReleaseDuplicadoError";
import type { Release } from "../../domain/Release";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import { CrearReleaseUseCase } from "./CrearReleaseUseCase";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

const baseRelease = (overrides: Partial<Release> = {}): Release => ({
	id: 1,
	organizacionId: 10,
	proyectoId: 2,
	creadoPorId: 5,
	creadoPor: { id: 5, nombre: "Víctor" },
	version: "1.0.0",
	titulo: "Primer release",
	notas: "Notas iniciales",
	estado: "borrador",
	publicadoEn: null,
	createdAt: new Date("2026-12-15T12:00:00Z"),
	updatedAt: null,
	artefactos: [],
	...overrides,
});

const accesoPermitido: AccesoProyectoRelease = {
	async exigir() {},
};

describe("CrearReleaseUseCase", () => {
	it("crea un release en borrador sin fecha de publicación", async () => {
		let creadoPublicadoEn: Date | null = new Date();
		const repo = {
			async buscarPorVersion() {
				return null;
			},
			async crear(datos) {
				creadoPublicadoEn = datos.publicadoEn;
				return baseRelease({
					version: datos.version,
					titulo: datos.titulo,
					notas: datos.notas,
					estado: datos.estado,
					publicadoEn: datos.publicadoEn,
				});
			},
		} as unknown as ReleaseRepository;

		const uc = new CrearReleaseUseCase(repo, accesoPermitido);
		const res = await uc.ejecutar(
			{ usuarioId: 5, organizacionId: 10, proyectoId: 2 },
			{
				version: "1.2.0",
				titulo: "Beta",
				notas: "Cambios",
				estado: "borrador",
			},
		);

		expect(creadoPublicadoEn).toBeNull();
		expect(res.version).toBe("1.2.0");
		expect(res.publicadoEn).toBeNull();
	});

	it("asigna publicadoEn cuando se crea directamente como publicado", async () => {
		const repo = {
			async buscarPorVersion() {
				return null;
			},
			async crear(datos) {
				return baseRelease({
					estado: datos.estado,
					publicadoEn: datos.publicadoEn,
				});
			},
		} as unknown as ReleaseRepository;

		const uc = new CrearReleaseUseCase(repo, accesoPermitido);
		const res = await uc.ejecutar(
			{ usuarioId: 5, organizacionId: 10, proyectoId: 2 },
			{
				version: "1.3.0",
				titulo: "Estable",
				notas: "",
				estado: "publicado",
			},
		);

		expect(res.estado).toBe("publicado");
		expect(res.publicadoEn).not.toBeNull();
	});

	it("lanza 409 si la versión ya existe en el proyecto", async () => {
		const repo = {
			async buscarPorVersion() {
				return baseRelease();
			},
		} as unknown as ReleaseRepository;

		const uc = new CrearReleaseUseCase(repo, accesoPermitido);
		expect(
			uc.ejecutar(
				{ usuarioId: 5, organizacionId: 10, proyectoId: 2 },
				{ version: "1.0.0", titulo: "", notas: "", estado: "borrador" },
			),
		).rejects.toBeInstanceOf(ReleaseDuplicadoError);
	});
});
