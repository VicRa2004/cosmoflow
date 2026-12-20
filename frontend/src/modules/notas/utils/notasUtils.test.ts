import { strFromU8 } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CarpetaDto, NotaDto } from "../api/notasApi";
import {
	agruparPorCarpeta,
	contarElementosCarpeta,
	contenidoDe,
	etiquetaElementos,
	ordenarNotas,
	ordenEnArbol,
	rutaDe,
	subarbol,
} from "./arbolCarpetas";
import { archivosZip } from "./exportar";
import { enLotes, leerArchivosObsidian } from "./obsidian";
import {
	formatearFechaNota,
	guardarVistaNotas,
	leerVistaNotas,
} from "./vistaNotas";

const carpeta = (id: number, nombre: string, padreId: number | null) =>
	({ id, nombre, padreId, icono: null, color: null }) as CarpetaDto;
// Viajes › Europa, y Trabajo suelta.
const carpetas = [
	carpeta(1, "Viajes", null),
	carpeta(2, "Europa", 1),
	carpeta(3, "Trabajo", null),
];
const nota = (titulo: string, carpetaId: number | null) =>
	({ titulo, carpetaId, contenido: `# ${titulo}` }) as NotaDto;

describe("árbol de carpetas", () => {
	it("ruta, subárbol y orden en profundidad con nivel", () => {
		expect(rutaDe(2, carpetas)).toEqual(["Viajes", "Europa"]);
		expect(rutaDe(null, carpetas)).toEqual([]);
		expect([...subarbol(1, carpetas)]).toEqual([1, 2]);
		expect(
			ordenEnArbol(carpetas).map(({ carpeta, nivel }) => [
				carpeta.nombre,
				nivel,
			]),
		).toEqual([
			["Viajes", 0],
			["Europa", 1],
			["Trabajo", 0],
		]);
	});
});

describe("archivosZip", () => {
	const notas = [
		nota("Lisboa", 2),
		nota("Lisboa", 2),
		nota("Plan/Q1", 3),
		nota("Suelta", null),
	];

	it("una carpeta: rutas relativas a ella, sin lo de fuera y sin pisar nombres", () => {
		const archivos = archivosZip(notas, carpetas, 1);
		expect(Object.keys(archivos)).toEqual([
			"Viajes/Europa/Lisboa.md",
			"Viajes/Europa/Lisboa (2).md",
		]);
		expect(strFromU8(archivos["Viajes/Europa/Lisboa.md"] as Uint8Array)).toBe(
			"# Lisboa",
		);
	});

	it("todo el ámbito, con nombres de archivo válidos", () => {
		expect(Object.keys(archivosZip(notas, carpetas, null))).toContain(
			"Trabajo/Plan-Q1.md",
		);
	});
});

describe("leerArchivosObsidian", () => {
	const archivo = (ruta: string, texto = "x") => {
		const f = new File([texto], ruta.split("/").at(-1) as string);
		Object.defineProperty(f, "webkitRelativePath", { value: ruta });
		return f;
	};

	it("conserva carpetas y contenido y salta lo oculto y lo que no es .md", async () => {
		const { notas, omitidas } = await leerArchivosObsidian([
			archivo("Vault/Ideas/App.md", "Ver [[Otra]]"),
			archivo("Vault/.obsidian/config.md"),
			archivo("Vault/foto.png"),
			archivo("Vault/Grande.md", "a".repeat(100_001)),
		]);
		expect(notas).toEqual([
			{ carpeta: ["Vault", "Ideas"], titulo: "App", contenido: "Ver [[Otra]]" },
		]);
		expect(omitidas).toEqual(["Grande.md"]);
	});

	it("trocea en lotes", () => {
		expect(enLotes([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
	});
});

describe("contenidoDe", () => {
	const carpetas = [
		{ id: 1, nombre: "A", padreId: null },
		{ id: 2, nombre: "B", padreId: 1 },
		{ id: 3, nombre: "C", padreId: null },
	];
	const nota = (titulo: string, carpetaId: number | null) => ({
		titulo,
		carpetaId,
	});
	const notas = [
		nota("zeta", null),
		nota("en A", 1),
		nota("en B", 2),
		nota("huérfana", 99),
	];
	const nombres = (carpetaId: number | null) => {
		const c = contenidoDe(carpetaId, carpetas, notas);
		return [
			...c.carpetas.map((x) => `${x.nombre}/`),
			...c.notas.map((x) => x.titulo),
		];
	};

	it("agrupa por carpeta: raíz primero, luego en orden de árbol, sin vacías", () => {
		const grupos = agruparPorCarpeta([...notas].reverse(), carpetas);
		expect(
			grupos.map((g) => [
				g.carpeta?.nombre ?? "Raíz",
				g.notas.map((n) => n.titulo),
			]),
		).toEqual([
			["Raíz", ["huérfana", "zeta"]],
			["A", ["en A"]],
			["B", ["en B"]],
		]);
	});

	it("solo lo que cuelga directamente de la carpeta, por nombre", () => {
		expect(nombres(null)).toEqual(["A/", "C/", "huérfana", "zeta"]);
		expect(nombres(1)).toEqual(["B/", "en A"]);
		expect(nombres(2)).toEqual(["en B"]);
	});

	it("pone las notas fijadas primero antes de ordenar alfabéticamente", () => {
		const c = contenidoDe(
			null,
			[],
			[
				{ titulo: "Alfa", carpetaId: null, isFijada: false },
				{ titulo: "Zeta", carpetaId: null, isFijada: true },
				{ titulo: "Beta", carpetaId: null, isFijada: true },
			],
		);
		expect(c.notas.map((n) => n.titulo)).toEqual(["Beta", "Zeta", "Alfa"]);
	});

	it("ordena carpetas y notas por fecha, de la más reciente, con las fijadas arriba", () => {
		const fechas = (dia: number) => ({
			createdAt: `2026-11-${dia}T00:00:00.000Z`,
			updatedAt: `2026-11-${30 - dia}T00:00:00.000Z`,
		});
		const c = contenidoDe(
			null,
			[
				{ id: 1, nombre: "Vieja", padreId: null, ...fechas(10) },
				{ id: 2, nombre: "Nueva", padreId: null, ...fechas(20) },
			],
			[
				{ titulo: "A", carpetaId: null, ...fechas(10) },
				{ titulo: "B", carpetaId: null, ...fechas(20) },
				{ titulo: "C", carpetaId: null, isFijada: true, ...fechas(11) },
			],
			"creada",
		);
		expect(c.carpetas.map((x) => x.nombre)).toEqual(["Nueva", "Vieja"]);
		expect(c.notas.map((n) => n.titulo)).toEqual(["C", "B", "A"]);
		expect(ordenarNotas(c.notas, "modificada").map((n) => n.titulo)).toEqual([
			"C",
			"A",
			"B",
		]);
	});
});

describe("contarElementosCarpeta y etiquetaElementos", () => {
	it("cuenta subcarpetas y notas directas y genera etiquetas en español", () => {
		const subcarpetas = [
			{ id: 1, nombre: "Trabajo", padreId: null },
			{ id: 2, nombre: "Proyectos", padreId: 1 },
			{ id: 3, nombre: "Archivado", padreId: 2 },
			{ id: 4, nombre: "Vacía", padreId: null },
		];
		const listaNotas = [{ carpetaId: 1 }, { carpetaId: 1 }, { carpetaId: 2 }];

		expect(contarElementosCarpeta(1, subcarpetas, listaNotas)).toBe(3);
		expect(contarElementosCarpeta(2, subcarpetas, listaNotas)).toBe(2);
		expect(contarElementosCarpeta(4, subcarpetas, listaNotas)).toBe(0);

		expect(etiquetaElementos(0)).toBe("Vacía");
		expect(etiquetaElementos(1)).toBe("1 elemento");
		expect(etiquetaElementos(3)).toBe("3 elementos");
	});
});

describe("vistaNotas y formatearFechaNota", () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("devuelve carpetas por defecto si no hay almacenamiento y persiste cambios válidos", () => {
		expect(leerVistaNotas()).toBe("carpetas");

		const mapa = new Map<string, string>();
		vi.stubGlobal("window", {
			localStorage: {
				getItem: (k: string) => mapa.get(k) ?? null,
				setItem: (k: string, v: string) => {
					mapa.set(k, v);
				},
			},
		});

		expect(leerVistaNotas()).toBe("carpetas");
		guardarVistaNotas("lista");
		expect(leerVistaNotas()).toBe("lista");
		guardarVistaNotas("carpetas");
		expect(leerVistaNotas()).toBe("carpetas");

		mapa.set("cosmoflow:notas-vista", "invalida");
		expect(leerVistaNotas()).toBe("carpetas");
	});

	it("formatea fechas ISO válidas e ignora vacías o inválidas", () => {
		expect(formatearFechaNota(undefined)).toBe("");
		expect(formatearFechaNota("no-es-fecha")).toBe("");
		const esteAnio = `${new Date().getFullYear()}-03-15T12:00:00.000Z`;
		expect(formatearFechaNota(esteAnio)).toMatch(/15/);
		expect(formatearFechaNota("2024-01-10T12:00:00.000Z")).toMatch(/2024/);
	});
});
