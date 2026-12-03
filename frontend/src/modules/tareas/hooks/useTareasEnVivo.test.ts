import { describe, expect, it } from "vitest";
import { hayCambio } from "./useTareasEnVivo";

describe("hayCambio", () => {
	it("detecta el evento cambio y no el latido", () => {
		expect(hayCambio('event: cambio\ndata: {"recurso":"tareas"}')).toBe(true);
		expect(hayCambio(": latido")).toBe(false);
	});
});
