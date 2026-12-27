import { describe, expect, it } from "bun:test";
import { aplicarEdicionContenido } from "./edicionIncremental";

describe("aplicarEdicionContenido", () => {
	it("debería anexar texto al final con separación limpia y encabezado opcional", () => {
		expect(
			aplicarEdicionContenido("", {
				modo: "anexar",
				texto: "Primer bloque",
			}),
		).toBe("Primer bloque");

		expect(
			aplicarEdicionContenido("Intro\n\n", {
				modo: "anexar",
				encabezado: "## Avance",
				texto: "- Punto 1",
			}),
		).toBe("Intro\n\n## Avance\n\n- Punto 1");
	});

	it("debería fallar al anexar sin texto", () => {
		expect(() =>
			aplicarEdicionContenido("Algo", { modo: "anexar", texto: "" }),
		).toThrow("texto");
	});

	it("debería reemplazar una coincidencia única preservando caracteres especiales de sustitución", () => {
		expect(
			aplicarEdicionContenido("Precio: viejo", {
				modo: "reemplazar",
				buscar: "viejo",
				reemplazarCon: "$100 $&",
			}),
		).toBe("Precio: $100 $&");
	});

	it("debería rechazar reemplazos inexistentes o ambiguos salvo con todas=true", () => {
		expect(() =>
			aplicarEdicionContenido("Hola mundo", {
				modo: "reemplazar",
				buscar: "ausente",
				reemplazarCon: "x",
			}),
		).toThrow("No se encontró");

		expect(() =>
			aplicarEdicionContenido("uno dos uno", {
				modo: "reemplazar",
				buscar: "uno",
				reemplazarCon: "tres",
			}),
		).toThrow("aparece 2 veces");

		expect(
			aplicarEdicionContenido("uno dos uno", {
				modo: "reemplazar",
				buscar: "uno",
				reemplazarCon: "tres",
				todas: true,
			}),
		).toBe("tres dos tres");
	});

	it("debería rechazar ediciones que superen el límite de 100 000 caracteres", () => {
		expect(() =>
			aplicarEdicionContenido("a".repeat(99_995), {
				modo: "anexar",
				texto: "b".repeat(20),
			}),
		).toThrow("supera el límite");
	});
});
