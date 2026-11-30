import { describe, expect, it } from "bun:test";
import { enlazaA } from "./wikilinks";

describe("enlazaA", () => {
	it.each([
		["Ver [[Lisboa]]", true],
		["Ver [[lisboa|la ciudad]]", true],
		["Ver [[Lisboa#Barrios]]", true],
		["Ver \\[\\[Lisboa]]", true],
		["Ver [[Lisboa 2]]", false],
		["Ver ![[Lisboa]]", false],
		["Ver [Lisboa](https://x.dev)", false],
	])("%s → %p", (contenido, esperado) => {
		expect(enlazaA(contenido, "Lisboa")).toBe(esperado);
	});
});
