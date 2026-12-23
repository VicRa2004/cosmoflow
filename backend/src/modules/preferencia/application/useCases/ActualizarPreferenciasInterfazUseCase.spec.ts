import { describe, expect, it, mock } from "bun:test";
import {
	PREFERENCIAS_PREDETERMINADAS,
	type PreferenciasInterfaz,
} from "../../domain/PreferenciasInterfaz";
import { ActualizarPreferenciasInterfazUseCase } from "./ActualizarPreferenciasInterfazUseCase";
import { ObtenerPreferenciasInterfazUseCase } from "./ObtenerPreferenciasInterfazUseCase";

/** `visibles` (id → organización) se puede cambiar para simular borrar o restaurar. */
function repoEnMemoria(
	inicial: Partial<PreferenciasInterfaz>,
	visibles = new Map<number, number>(),
) {
	let datos = inicial;
	return {
		obtener: mock(async () => datos),
		guardar: mock(async (_id: number, nuevos: PreferenciasInterfaz) => {
			datos = nuevos;
		}),
		proyectosVisibles: mock(async () => visibles),
	};
}

describe("ActualizarPreferenciasInterfazUseCase", () => {
	it("mezcla lo enviado con lo guardado y las predeterminadas", async () => {
		const repo = repoEnMemoria({ markdownFuente: "serif" });
		const useCase = new ActualizarPreferenciasInterfazUseCase(
			repo,
			new ObtenerPreferenciasInterfazUseCase(repo),
		);

		const resultado = await useCase.ejecutar(7, { pendientesNotas: true });

		const esperado = {
			...PREFERENCIAS_PREDETERMINADAS,
			markdownFuente: "serif",
			pendientesNotas: true,
		};
		expect(resultado).toEqual(esperado);
		expect(repo.guardar).toHaveBeenCalledWith(7, esperado);
	});

	it("un fijado en la papelera no ocupa cupo, se conserva y al restaurar espera sitio", async () => {
		const visibles = new Map([1, 2, 3, 4, 6].map((id) => [id, 10]));
		visibles.set(7, 20);
		const repo = repoEnMemoria(
			{ proyectosFijados: { "10": [1, 2, 3, 4, 5], "20": [7, 8] } },
			visibles,
		);
		const obtener = new ObtenerPreferenciasInterfazUseCase(repo);
		const actualizar = new ActualizarPreferenciasInterfazUseCase(repo, obtener);
		const mostrados = async () => (await obtener.ejecutar(7)).proyectosFijados;

		expect(await mostrados()).toEqual({ "10": [1, 2, 3, 4], "20": [7] });

		// Fija otro en el hueco: el borrado queda detrás y la otra organización intacta.
		await actualizar.ejecutar(7, {
			proyectosFijados: { "10": [1, 2, 3, 4, 6], "20": [7] },
		});
		visibles.set(5, 10).set(8, 20);
		expect(await mostrados()).toEqual({
			"10": [1, 2, 3, 4, 6],
			"20": [7, 8],
		});

		// Al desfijar uno entra el que esperaba.
		const tras = await actualizar.ejecutar(7, {
			proyectosFijados: { "10": [2, 3, 4, 6], "20": [7, 8] },
		});
		expect(tras.proyectosFijados["10"]).toEqual([2, 3, 4, 6, 5]);
	});

	it("descarta ids enviados que no ve o son de otra organización", async () => {
		const repo = repoEnMemoria({}, new Map([[1, 10]]));
		await new ActualizarPreferenciasInterfazUseCase(
			repo,
			new ObtenerPreferenciasInterfazUseCase(repo),
		).ejecutar(7, { proyectosFijados: { "10": [1, 99], "20": [1] } });

		expect(repo.guardar.mock.calls[0]?.[1].proyectosFijados).toEqual({
			"10": [1],
			"20": [],
		});
	});
});
