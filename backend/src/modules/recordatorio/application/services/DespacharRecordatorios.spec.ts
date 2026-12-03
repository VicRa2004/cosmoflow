import { describe, expect, it, mock } from "bun:test";
import type { DomainEvent } from "@/core/shared/domain/events/DomainEvent";
import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { Recordatorio } from "../../domain/Recordatorio";
import type { RecordatorioRepository } from "../../domain/repository/RecordatorioRepository";
import { DespacharRecordatorios } from "./DespacharRecordatorios";

describe("DespacharRecordatorios", () => {
	const uow: UnitOfWork = {
		ejecutar: async (trabajo) => trabajo(),
	};

	it("despacha personal de una sola vez, lo marca terminado y publica evento", async () => {
		const rec = Recordatorio.reconstituir(
			10,
			5,
			{
				titulo: "Renovar dominio",
				descripcion: "caduca hoy",
				organizacionId: null,
				paraTodos: false,
				destinatarioIds: [],
				zonaHoraria: "UTC",
				fechaInicio: "2026-12-01",
				horaLocal: "09:00",
				tipoRepeticion: "una_vez",
				intervalo: 1,
				diasSemana: [],
				fechaFin: null,
				maxRepeticiones: null,
			},
			{
				estado: "activo",
				proximaOcurrencia: new Date("2026-12-01T09:00:00Z"),
				ultimoEnvioEn: null,
				ocurrenciasEnviadas: 0,
			},
		);

		let guardado: Recordatorio | null = null;
		const publicados: DomainEvent[] = [];

		const repo = {
			listarPendientesParaDespachar: mock(async () => [rec]),
			buscarPorId: mock(async () => rec),
			actualizar: mock(async (r: Recordatorio) => {
				guardado = r;
				return r;
			}),
			obtenerMiembrosOrganizacion: mock(async () => []),
		} as unknown as RecordatorioRepository;

		const bus = {
			publish: mock(async (e: DomainEvent) => {
				publicados.push(e);
			}),
		} as unknown as EventBus;

		const despachar = new DespacharRecordatorios(repo, uow, bus);
		const total = await despachar.ejecutar(new Date("2026-12-01T09:00:30Z"));

		expect(total).toBe(1);
		expect(guardado?.getEjecucion()).toMatchObject({
			estado: "terminado",
			proximaOcurrencia: null,
			ocurrenciasEnviadas: 1,
		});
		expect(publicados).toHaveLength(1);
		expect(publicados[0]?.eventName).toBe("recordatorio.disparado");
		expect(publicados[0]?.data).toMatchObject({
			recordatorioId: 10,
			organizacionId: null,
			usuarioIds: [5],
			titulo: "Renovar dominio",
		});
	});

	it("despacha de organización para todos y calcula la siguiente ocurrencia diaria", async () => {
		const rec = Recordatorio.reconstituir(
			20,
			1,
			{
				titulo: "Daily",
				descripcion: "",
				organizacionId: 3,
				paraTodos: true,
				destinatarioIds: [],
				zonaHoraria: "UTC",
				fechaInicio: "2026-12-01",
				horaLocal: "10:00",
				tipoRepeticion: "diaria",
				intervalo: 1,
				diasSemana: [],
				fechaFin: null,
				maxRepeticiones: null,
			},
			{
				estado: "activo",
				proximaOcurrencia: new Date("2026-12-01T10:00:00Z"),
				ultimoEnvioEn: null,
				ocurrenciasEnviadas: 0,
			},
		);

		const publicados: DomainEvent[] = [];
		const repo = {
			listarPendientesParaDespachar: mock(async () => [rec]),
			buscarPorId: mock(async () => rec),
			actualizar: mock(async (r: Recordatorio) => r),
			obtenerMiembrosOrganizacion: mock(async () => [1, 2, 4]),
		} as unknown as RecordatorioRepository;

		const bus = {
			publish: mock(async (e: DomainEvent) => {
				publicados.push(e);
			}),
		} as unknown as EventBus;

		const despachar = new DespacharRecordatorios(repo, uow, bus);
		const total = await despachar.ejecutar(new Date("2026-12-01T10:00:10Z"));

		expect(total).toBe(1);
		expect(rec.getEjecucion().estado).toBe("activo");
		expect(rec.getEjecucion().proximaOcurrencia?.toISOString()).toBe(
			"2026-12-02T10:00:00.000Z",
		);
		expect(publicados[0]?.data).toMatchObject({
			organizacionId: 3,
			usuarioIds: [1, 2, 4],
		});
	});
});
