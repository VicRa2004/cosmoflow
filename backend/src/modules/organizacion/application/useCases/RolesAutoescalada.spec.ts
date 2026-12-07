import { describe, expect, it, mock } from "bun:test";
import { PermisoNoRepartibleError } from "../../domain/error/PermisoNoRepartibleError";
import { Organizacion } from "../../domain/Organizacion";
import { RolOrganizacion } from "../../domain/RolOrganizacion";
import { ActualizarRolUseCase } from "./ActualizarRolUseCase";
import { AsignarRolesUseCase } from "./AsignarRolesUseCase";
import { CrearRolUseCase } from "./CrearRolUseCase";

const ADMIN = 1;
const GESTOR = 2; // solo `roles:gestionar` y `tags:gestionar`
const OTRO = 3;

const MENOR = RolOrganizacion.reconstituir(100, 10, "Tags", ["tags:gestionar"]);
const MAYOR = RolOrganizacion.reconstituir(101, 10, "Jefe", ["tareas:asignar"]);

const preparar = (rolesDeOtro: number[] = []) => {
	const organizacion = Organizacion.reconstituir(10, {
		nombre: "Acme",
		descripcion: "",
		color: "#6366f1",
		avatar: null,
	});
	const organizaciones = {
		buscarPorId: mock(async (usuarioId: number) => ({
			organizacion,
			isAdmin: usuarioId === ADMIN,
			permisos:
				usuarioId === GESTOR ? ["roles:gestionar", "tags:gestionar"] : [],
		})),
		buscarMiembros: mock(async () => [
			{ usuarioId: OTRO, roles: rolesDeOtro.map((id) => ({ id, nombre: "" })) },
		]),
	};
	const roles = {
		buscar: mock(async () =>
			[MENOR, MAYOR].map((rol) => ({ rol, totalMiembros: 0 })),
		),
		buscarPorId: mock(
			async (_org: number, id: number) =>
				[MENOR, MAYOR].find((r) => r.getId() === id) ?? null,
		),
		buscarPorNombre: mock(async () => null),
		sonRolesDe: mock(async () => true),
		crear: mock(async (r: RolOrganizacion) =>
			RolOrganizacion.reconstituir(102, 10, r.getNombre(), r.getPermisos()),
		),
		actualizar: mock(async (r: RolOrganizacion) => r),
		contarMiembros: mock(async () => 0),
		asignar: mock(async () => {}),
	};
	const deps = [organizaciones as never, roles as never] as const;
	return {
		roles,
		crear: new CrearRolUseCase(...deps),
		actualizar: new ActualizarRolUseCase(...deps),
		asignar: new AsignarRolesUseCase(...deps),
	};
};

describe("Roles: nadie reparte permisos que no tiene", () => {
	it("el gestor no crea un rol con permisos que le faltan", async () => {
		const { crear } = preparar();
		await expect(
			crear.ejecutar(GESTOR, 10, { nombre: "X", permisos: ["tareas:asignar"] }),
		).rejects.toThrow(PermisoNoRepartibleError);
		await crear.ejecutar(GESTOR, 10, {
			nombre: "Y",
			permisos: ["tags:gestionar"],
		});
	});

	it("el gestor no edita un rol para ampliarlo ni toca uno mayor", async () => {
		const { actualizar } = preparar();
		await expect(
			actualizar.ejecutar(GESTOR, 10, 100, {
				nombre: "Tags",
				permisos: ["tags:gestionar", "miembros:expulsar"],
			}),
		).rejects.toThrow(PermisoNoRepartibleError);
		await expect(
			actualizar.ejecutar(GESTOR, 10, 101, { nombre: "Jefe", permisos: [] }),
		).rejects.toThrow(PermisoNoRepartibleError);
	});

	it("el gestor no da ni quita un rol mayor, pero conserva el que ya tenía", async () => {
		const sinMayor = preparar();
		await expect(
			sinMayor.asignar.ejecutar(GESTOR, 10, GESTOR, [101]),
		).rejects.toThrow(PermisoNoRepartibleError);
		const conMayor = preparar([101]);
		await expect(
			conMayor.asignar.ejecutar(GESTOR, 10, OTRO, []),
		).rejects.toThrow(PermisoNoRepartibleError);
		await conMayor.asignar.ejecutar(GESTOR, 10, OTRO, [101, 100]);
		expect(conMayor.roles.asignar).toHaveBeenCalledWith(10, OTRO, [101, 100]);
	});

	it("el admin reparte cualquier permiso", async () => {
		const { asignar, crear } = preparar();
		await asignar.ejecutar(ADMIN, 10, OTRO, [101]);
		await crear.ejecutar(ADMIN, 10, {
			nombre: "Z",
			permisos: ["tareas:asignar"],
		});
	});
});
