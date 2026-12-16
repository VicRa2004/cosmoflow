import { describe, expect, it } from "bun:test";
import type { Almacenamiento } from "@/core/shared/domain/Almacenamiento";
import { ArtefactoDemasiadoGrandeError } from "../../domain/error/ArtefactoDemasiadoGrandeError";
import { ArtefactoInvalidoError } from "../../domain/error/ArtefactoInvalidoError";
import type { Release } from "../../domain/Release";
import type { ReleaseRepository } from "../../domain/repository/ReleaseRepository";
import { SubirArtefactoUseCase } from "./SubirArtefactoUseCase";
import type { AccesoProyectoRelease } from "./verificarAccesoProyecto";

const accesoPermitido: AccesoProyectoRelease = {
	async exigir() {},
};

const releaseBase: Release = {
	id: 7,
	organizacionId: 1,
	proyectoId: 2,
	creadoPorId: 1,
	creadoPor: { id: 1, nombre: "Admin" },
	version: "0.19.0",
	titulo: "Release",
	notas: "",
	estado: "borrador",
	publicadoEn: null,
	createdAt: new Date("2026-12-15T10:00:00Z"),
	updatedAt: null,
	artefactos: [],
};

describe("SubirArtefactoUseCase", () => {
	it("sube un .aab válido, calcula sha256 e infiere plataforma android", async () => {
		const guardados: string[] = [];
		const almacenamiento: Almacenamiento = {
			async guardar(clave) {
				guardados.push(clave);
			},
			async obtener() {
				return null;
			},
			async eliminar() {},
		};
		const repo = {
			async buscarPorId() {
				return releaseBase;
			},
			async agregarArtefacto(datos) {
				return {
					id: 99,
					releaseId: datos.releaseId,
					subidoPorId: datos.subidoPorId,
					subidoPor: { id: 1, nombre: "Admin" },
					nombre: datos.nombre,
					clave: datos.clave,
					tipo: datos.tipo,
					plataforma: datos.plataforma,
					bytes: datos.bytes,
					sha256: datos.sha256,
					createdAt: new Date("2026-12-15T10:01:00Z"),
				};
			},
		} as unknown as ReleaseRepository;

		const uc = new SubirArtefactoUseCase(
			repo,
			almacenamiento,
			accesoPermitido,
			1024 * 1024,
		);
		const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x01, 0x02]);
		const dto = await uc.ejecutar(
			{ usuarioId: 1, organizacionId: 1, proyectoId: 2 },
			7,
			{ nombre: "cosmoflow-0.19.0.aab", datos: bytes },
		);

		expect(guardados).toHaveLength(1);
		expect(guardados[0]).toMatch(/^releases\/1\/2\/7\/.+\.aab$/);
		expect(dto.plataforma).toBe("android");
		expect(dto.sha256).toHaveLength(64);
		expect(dto.url).toBe(
			"/api/organizaciones/1/proyectos/2/releases/7/artefactos/99",
		);
	});

	it("rechaza artefactos que superan maxBytes o tienen contenido inválido", async () => {
		const almacenamiento: Almacenamiento = {
			async guardar() {},
			async obtener() {
				return null;
			},
			async eliminar() {},
		};
		const repo = {
			async buscarPorId() {
				return releaseBase;
			},
		} as unknown as ReleaseRepository;

		const uc = new SubirArtefactoUseCase(
			repo,
			almacenamiento,
			accesoPermitido,
			10,
		);

		expect(
			uc.ejecutar({ usuarioId: 1, organizacionId: 1, proyectoId: 2 }, 7, {
				nombre: "grande.apk",
				datos: new Uint8Array(11),
			}),
		).rejects.toBeInstanceOf(ArtefactoDemasiadoGrandeError);

		expect(
			uc.ejecutar({ usuarioId: 1, organizacionId: 1, proyectoId: 2 }, 7, {
				nombre: "falso.apk",
				datos: new Uint8Array([0x00, 0x01]),
			}),
		).rejects.toBeInstanceOf(ArtefactoInvalidoError);
	});

	it("limpia el archivo del almacenamiento si falla el guardado en BD", async () => {
		const eliminados: string[] = [];
		const almacenamiento: Almacenamiento = {
			async guardar() {},
			async obtener() {
				return null;
			},
			async eliminar(clave) {
				eliminados.push(clave);
			},
		};
		const repo = {
			async buscarPorId() {
				return releaseBase;
			},
			async agregarArtefacto() {
				throw new Error("fallo BD");
			},
		} as unknown as ReleaseRepository;

		const uc = new SubirArtefactoUseCase(
			repo,
			almacenamiento,
			accesoPermitido,
			1024,
		);
		await expect(
			uc.ejecutar({ usuarioId: 1, organizacionId: 1, proyectoId: 2 }, 7, {
				nombre: "app.apk",
				datos: new Uint8Array([0x50, 0x4b, 0x03, 0x04]),
			}),
		).rejects.toThrow("fallo BD");

		expect(eliminados).toHaveLength(1);
	});
});
