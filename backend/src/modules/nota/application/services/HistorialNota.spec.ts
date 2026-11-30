import { describe, expect, it, mock } from "bun:test";
import { Nota } from "../../domain/Nota";
import { HistorialNota, TOPE_VERSIONES } from "./HistorialNota";

const AHORA = new Date("2026-11-30T12:00:00Z");
const EDITADA = new Date("2026-11-30T09:00:00Z");
const nota = () =>
	Nota.reconstituir(
		1,
		7,
		{ titulo: "Demo", contenido: "v1", tagIds: [], carpetaId: null },
		EDITADA,
	);

const preparar = (ultima: Date | null) => {
	const versiones = {
		ultimaGuardada: mock(async () => ultima),
		guardar: mock(async () => {}),
	};
	return {
		versiones,
		historial: new HistorialNota(versiones as never, () => AHORA),
	};
};

describe("HistorialNota", () => {
	it("guarda el estado anterior con la fecha en que se editó", async () => {
		const { historial, versiones } = preparar(null);
		await historial.antesDeCambiar(nota(), { contenido: "v2" });
		expect(versiones.guardar).toHaveBeenCalledWith(
			1,
			{ titulo: "Demo", contenido: "v1", editadaEn: EDITADA },
			TOPE_VERSIONES,
		);
	});

	it("no guarda si no cambian título ni contenido", async () => {
		const { historial, versiones } = preparar(null);
		await historial.antesDeCambiar(nota(), { contenido: "v1" });
		await historial.antesDeCambiar(nota(), {});
		expect(versiones.guardar).not.toHaveBeenCalled();
	});

	it("una versión por cada 10 minutos de edición, salvo `siempre`", async () => {
		const { historial, versiones } = preparar(new Date("2026-11-30T11:55:00Z"));
		await historial.antesDeCambiar(nota(), { titulo: "Otro" });
		expect(versiones.guardar).not.toHaveBeenCalled();
		await historial.antesDeCambiar(nota(), { titulo: "Otro" }, true);
		expect(versiones.guardar).toHaveBeenCalledTimes(1);
	});

	it("pasados 10 minutos vuelve a guardar", async () => {
		const { historial, versiones } = preparar(new Date("2026-11-30T11:49:00Z"));
		await historial.antesDeCambiar(nota(), { contenido: "v2" });
		expect(versiones.guardar).toHaveBeenCalledTimes(1);
	});
});
