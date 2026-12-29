import { beforeEach, describe, expect, it, mock } from "bun:test";
import type { Ticket } from "../../domain/repository/TicketRepository";
import { haceDias } from "../../domain/Ticket";
import { AccesoTickets } from "../services/AccesoTickets";
import {
	CerrarTicketsResueltosUseCase,
	ReabrirTicketUseCase,
	ResponderTicketUseCase,
} from "./CambiarTicketUseCases";
import { CategoriasTicketUseCases } from "./CategoriasTicketUseCases";
import { ObtenerTicketsUseCase } from "./ConsultarTicketsUseCases";
import { CrearTicketUseCase } from "./CrearTicketUseCase";
import { TareasTicketUseCases } from "./TareasTicketUseCases";

const ticket = (datos: Partial<Ticket> = {}): Ticket => ({
	id: 1,
	organizacionId: 10,
	numero: 1,
	titulo: "No carga",
	descripcion: "",
	tipo: "falla",
	prioridad: "media",
	estado: "abierto",
	createdAt: new Date(),
	primeraRespuestaEn: null,
	resueltoEn: null,
	cerradoEn: null,
	proyecto: null,
	categoria: null,
	creadoPor: { id: 2, nombre: "Carla" },
	asignadoA: null,
	...datos,
});

/** El usuario 1 es del equipo y gestiona; el 2, cliente con el proyecto 5. */
const repo = {
	buscar: mock(),
	listar: mock(),
	crear: mock(),
	reservarNumero: mock(),
	actualizar: mock(),
	registrarEventos: mock(),
	crearMensaje: mock(),
	proyectosDeCliente: mock(),
	resueltosAntesDe: mock(),
	cerrarSiResuelto: mock(),
	vincular: mock(),
	proyectoBorrado: mock(),
	categorias: mock(),
	bloquearCategorias: mock(),
	crearCategoria: mock(),
	renombrarCategoria: mock(),
	borrarCategoria: mock(),
	existeCategoria: mock(),
};
const permisosDe = mock();
const acceso = new AccesoTickets({ permisosDe } as never, repo as never);
const uow = {
	ejecutar: (trabajo: () => Promise<unknown>) => trabajo(),
} as never;
const r = repo as never;

beforeEach(() => {
	for (const f of [...Object.values(repo), permisosDe]) f.mockReset();
	permisosDe.mockImplementation(async (usuarioId: number) =>
		usuarioId === 1 ? ["tickets:gestionar"] : null,
	);
	repo.proyectosDeCliente.mockImplementation(async (usuarioId: number) =>
		usuarioId === 2 ? [5] : null,
	);
	repo.buscar.mockResolvedValue(ticket());
	repo.crearMensaje.mockResolvedValue({
		id: 3,
		contenido: "x",
		interno: false,
		createdAt: new Date(),
		autor: null,
	});
});

describe("ResponderTicketUseCase", () => {
	const responder = (usuarioId: number, interno = false) =>
		new ResponderTicketUseCase(acceso, r, uow).ejecutar(usuarioId, 10, 1, {
			contenido: "x",
			interno,
		});

	it("responde el equipo: esperando_cliente y primera respuesta", async () => {
		await responder(1);
		expect(repo.actualizar.mock.calls[0]?.[1]).toMatchObject({
			estado: "esperando_cliente",
			primeraRespuestaEn: expect.any(Date),
		});
	});

	it("responde el cliente: en_progreso, sin contar como primera respuesta", async () => {
		await responder(2);
		const cambios = repo.actualizar.mock.calls[0]?.[1];
		expect(cambios.estado).toBe("en_progreso");
		expect(cambios.primeraRespuestaEn).toBeUndefined();
	});

	it("una nota interna no cambia nada, y el cliente no puede escribirlas", async () => {
		await responder(1, true);
		expect(repo.actualizar).not.toHaveBeenCalled();
		await expect(responder(2, true)).rejects.toMatchObject({ code: 403 });
	});

	it("el cliente no reabre respondiendo pasado el plazo (409)", async () => {
		repo.buscar.mockResolvedValue(
			ticket({ estado: "cerrado", resueltoEn: haceDias(15, new Date()) }),
		);
		await expect(responder(2)).rejects.toMatchObject({ code: 409 });
		await expect(
			new ReabrirTicketUseCase(acceso, r, uow).ejecutar(2, 10, 1),
		).rejects.toMatchObject({ code: 409 });
		expect(repo.crearMensaje).not.toHaveBeenCalled();
	});
});

describe("CrearTicketUseCase", () => {
	const crear = (usuarioId: number, extra: object = {}) =>
		new CrearTicketUseCase(acceso, r, uow).ejecutar(usuarioId, 10, {
			titulo: "t",
			tipo: "duda",
			...extra,
		});

	it("el equipo abre a nombre del cliente, con el número reservado", async () => {
		repo.reservarNumero.mockResolvedValue(7);
		repo.crear.mockResolvedValue(1);
		await crear(1, { clienteId: 2 });
		expect(repo.crear.mock.calls[0]?.[0]).toMatchObject({
			creadoPorId: 2,
			numero: 7,
		});
	});

	it("ni en un proyecto sin acceso, ni en nombre de otro, ni sin cliente", async () => {
		await expect(crear(2, { proyectoId: 6 })).rejects.toMatchObject({
			code: 404,
		});
		await expect(crear(2, { clienteId: 9 })).rejects.toMatchObject({
			code: 403,
		});
		await expect(crear(1)).rejects.toMatchObject({ code: 400 });
		await expect(crear(1, { clienteId: 9 })).rejects.toMatchObject({
			code: 404,
		});
		expect(repo.crear).not.toHaveBeenCalled();
	});
});

describe("CrearTicketUseCase: categoría", () => {
	it("un cliente no puede elegirla", async () => {
		await expect(
			new CrearTicketUseCase(acceso, r, uow).ejecutar(2, 10, {
				titulo: "x",
				tipo: "falla",
				categoriaId: 7,
			}),
		).rejects.toMatchObject({ code: 403 });
		expect(repo.crear).not.toHaveBeenCalled();
	});
});

describe("ObtenerTicketsUseCase", () => {
	it("al cliente lo limita a los suyos y sin filtros que delaten al equipo", async () => {
		repo.listar.mockResolvedValue({ datos: [ticket()], total: 1 });
		const { datos } = await new ObtenerTicketsUseCase(acceso, r).ejecutar(
			2,
			10,
			{ pagina: 1, limite: 20, asignadoAId: 1, sinAsignar: true, clienteId: 3 },
		);
		expect(repo.listar.mock.calls[0]?.[1]).toEqual({});
		expect(repo.listar.mock.calls[0]?.[4]).toEqual({
			creadoPorId: 2,
			proyectoIds: [5],
		});
		expect(datos[0]).not.toHaveProperty("asignadoA");
	});

	it("un interno sin permisos de tickets → 403", async () => {
		permisosDe.mockResolvedValue([]);
		await expect(
			new ObtenerTicketsUseCase(acceso, r).ejecutar(4, 10, {
				pagina: 1,
				limite: 20,
			}),
		).rejects.toMatchObject({ code: 403 });
	});
});

describe("TareasTicketUseCases", () => {
	const tareas = { ver: mock(), crear: mock() };
	const casos = new TareasTicketUseCases(
		acceso,
		r,
		tareas as never,
		uow,
		"https://app.dev",
	);

	it("sin proyecto exige destino; con proyecto usa el suyo", async () => {
		await expect(casos.convertir(1, 10, 1, {})).rejects.toMatchObject({
			code: 400,
		});
		repo.buscar.mockResolvedValue(ticket({ proyecto: { id: 5, nombre: "p" } }));
		tareas.crear.mockResolvedValue(99);
		await casos.convertir(1, 10, 1, {});
		expect(tareas.crear.mock.calls[0]?.slice(0, 3)).toEqual([
			1,
			10,
			{ proyectoId: 5 },
		]);
	});

	it("con el proyecto borrado pide destino y lo acepta", async () => {
		repo.buscar.mockResolvedValue(ticket({ proyecto: { id: 5, nombre: "p" } }));
		repo.proyectoBorrado.mockResolvedValue(true);
		await expect(casos.convertir(1, 10, 1, {})).rejects.toThrow("se borró");
		tareas.crear.mockReset().mockResolvedValue(99);
		await casos.convertir(1, 10, 1, { organizacionId: 10 });
		expect(tareas.crear.mock.calls[0]?.[2]).toEqual({ organizacionId: 10 });
	});

	it("no vincula una tarea que no ve o de otra organización", async () => {
		for (const tarea of [null, { organizacionId: 11 }]) {
			tareas.ver.mockResolvedValue(tarea);
			await expect(casos.vincular(1, 10, 1, 99)).rejects.toMatchObject({
				code: 404,
			});
		}
		expect(repo.vincular).not.toHaveBeenCalled();
	});
});

describe("CerrarTicketsResueltosUseCase", () => {
	it("si otra réplica ya lo cerró, no repite el evento", async () => {
		repo.resueltosAntesDe.mockResolvedValue([1, 2]);
		repo.cerrarSiResuelto.mockImplementation(async (id: number) => id === 2);
		await new CerrarTicketsResueltosUseCase(r, uow).ejecutar();
		expect(repo.registrarEventos).toHaveBeenCalledTimes(1);
		expect(repo.registrarEventos.mock.calls[0]?.[0]).toBe(2);
	});
});

describe("CategoriasTicketUseCases", () => {
	const casos = new CategoriasTicketUseCases(acceso, r, uow);

	it("exige tickets:configurar; a un cliente no le existe la organización", async () => {
		await expect(casos.listar(1, 10)).rejects.toMatchObject({ code: 403 });
		await expect(casos.crear(2, 10, "x")).rejects.toMatchObject({ code: 404 });
		expect(repo.crearCategoria).not.toHaveBeenCalled();
	});

	it("no repite nombre entre las activas, salvo consigo misma", async () => {
		permisosDe.mockResolvedValue(["tickets:configurar"]);
		repo.categorias.mockResolvedValue([{ id: 7, nombre: "Pagos" }]);
		repo.existeCategoria.mockResolvedValue(true);
		await expect(casos.crear(1, 10, "PAGOS")).rejects.toMatchObject({
			code: 409,
		});
		await expect(casos.renombrar(1, 10, 8, "pagos")).rejects.toMatchObject({
			code: 409,
		});
		await casos.renombrar(1, 10, 7, "PAGOS");
		expect(repo.renombrarCategoria.mock.calls).toEqual([[7, "PAGOS"]]);
	});
});
