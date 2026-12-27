import { describe, expect, it } from "vitest";
import {
	alcancesDesdeNiveles,
	coincidePreset,
	nivelesDesdeAlcances,
	PRESETS_ALCANCES,
	resumirAlcances,
} from "./alcancesToken";

describe("alcancesToken", () => {
	it("convierte entre lista de alcances y mapa por área", () => {
		const niveles = nivelesDesdeAlcances([
			"releases:escribir",
			"busqueda:leer",
			"metricas:leer",
			"tickets:leer",
		]);
		expect(niveles.releases).toBe("escribir");
		expect(niveles.busqueda).toBe("leer");
		expect(niveles.metricas).toBe("leer");
		expect(niveles.tickets).toBe("leer");
		expect(niveles.tareas).toBe("");

		expect(alcancesDesdeNiveles(niveles)).toEqual([
			"releases:escribir",
			"tickets:leer",
			"busqueda:leer",
			"metricas:leer",
		]);
	});

	it("identifica los presets rápidos por nombre en el resumen", () => {
		expect(resumirAlcances(null)).toBe("acceso completo");
		for (const preset of PRESETS_ALCANCES) {
			expect(coincidePreset(preset.alcances, preset)).toBe(true);
			expect(resumirAlcances(preset.alcances)).toBe(preset.nombre);
		}
		expect(resumirAlcances(["tareas:leer"])).toBe("1 permiso limitado");
		expect(resumirAlcances(["tareas:leer", "notas:leer"])).toBe(
			"2 permisos limitados",
		);
	});
});
