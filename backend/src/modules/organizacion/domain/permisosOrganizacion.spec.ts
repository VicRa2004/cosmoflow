import { describe, expect, it } from "bun:test";
import {
	esPermisoOrganizacion,
	PERMISOS_CLIENTE,
} from "./permisosOrganizacion";

describe("permisos del cliente", () => {
	it("ninguno se puede repartir en un rol", () => {
		expect(PERMISOS_CLIENTE.filter(esPermisoOrganizacion)).toEqual([]);
	});
});
