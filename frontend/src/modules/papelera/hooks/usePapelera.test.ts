import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { quitarErroresDeCache } from "./usePapelera";

describe("quitarErroresDeCache", () => {
	it("quita el error 404 guardado del detalle, pero conserva las consultas con datos", async () => {
		const qc = new QueryClient({
			defaultOptions: { queries: { retry: false } },
		});
		await qc
			.fetchQuery({
				queryKey: ["tareas", "detalle", 7],
				queryFn: () => Promise.reject(new Error("404")),
			})
			.catch(() => undefined);
		qc.setQueryData(["tareas", "lista"], [1]);
		expect(qc.getQueryState(["tareas", "detalle", 7])?.status).toBe("error");

		quitarErroresDeCache(qc, ["tareas"]);

		expect(qc.getQueryState(["tareas", "detalle", 7])).toBeUndefined();
		expect(qc.getQueryData(["tareas", "lista"])).toEqual([1]);
	});
});
