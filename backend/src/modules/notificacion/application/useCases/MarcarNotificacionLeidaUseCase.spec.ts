import { describe, expect, it, mock } from "bun:test";
import { NotificacionNoEncontradaError } from "../../domain/error/NotificacionNoEncontradaError";
import { AppCanal } from "../../infrastructure/canales/AppCanal";
import { MarcarNotificacionLeidaUseCase } from "./MarcarNotificacionLeidaUseCase";
import { MarcarTodasNotificacionesLeidasUseCase } from "./MarcarTodasNotificacionesLeidasUseCase";

describe("AppCanal y bandeja de notificaciones (#51)", () => {
	it("AppCanal guarda el aviso y publica notificacion.creada", async () => {
		const crear = mock(async () => 15);
		const publish = mock(async () => {});
		const canal = new AppCanal({ crear } as never, { publish } as never);

		await canal.enviar(
			{
				usuarioId: 7,
				email: "ana@example.com",
				nombre: "Ana",
				telegramChatId: null,
				pushTokens: [],
			},
			{
				asunto: "Te asignaron una tarea",
				texto: "Revisa el despliegue",
				enlace: "https://app.test/tareas/42",
				destino: { tipo: "tarea", id: 42 },
				evento: "tareaAsignada",
				actorId: 3,
			},
		);

		expect(crear).toHaveBeenCalledWith({
			usuarioId: 7,
			asunto: "Te asignaron una tarea",
			texto: "Revisa el despliegue",
			enlace: "https://app.test/tareas/42",
			tipo: "tarea",
			recursoId: 42,
			evento: "tareaAsignada",
			actorId: 3,
		});
		expect(publish).toHaveBeenCalledWith(
			expect.objectContaining({
				eventName: "notificacion.creada",
				data: { notificacionId: 15, usuarioId: 7 },
			}),
		);
	});

	it("MarcarNotificacionLeidaUseCase lanza 404 si no existe o es de otro usuario", async () => {
		const publish = mock(async () => {});
		const useCase = new MarcarNotificacionLeidaUseCase(
			{
				marcarLeida: mock(async () => false),
			} as never,
			{ publish } as never,
		);

		await expect(useCase.ejecutar(7, 99)).rejects.toThrow(
			NotificacionNoEncontradaError,
		);
		expect(publish).not.toHaveBeenCalled();
	});

	it("MarcarNotificacionLeidaUseCase publica notificacion.leida al marcarla", async () => {
		const publish = mock(async () => {});
		const useCase = new MarcarNotificacionLeidaUseCase(
			{
				marcarLeida: mock(async () => true),
			} as never,
			{ publish } as never,
		);

		await useCase.ejecutar(7, 15);

		expect(publish).toHaveBeenCalledWith(
			expect.objectContaining({
				eventName: "notificacion.leida",
				data: { notificacionId: 15, usuarioId: 7 },
			}),
		);
	});

	it("MarcarTodasNotificacionesLeidasUseCase publica solo si marcó alguna", async () => {
		const publish = mock(async () => {});
		const sinCambios = new MarcarTodasNotificacionesLeidasUseCase(
			{ marcarTodasLeidas: mock(async () => 0) } as never,
			{ publish } as never,
		);
		await sinCambios.ejecutar(7);
		expect(publish).not.toHaveBeenCalled();

		const conCambios = new MarcarTodasNotificacionesLeidasUseCase(
			{ marcarTodasLeidas: mock(async () => 3) } as never,
			{ publish } as never,
		);
		await conCambios.ejecutar(7);
		expect(publish).toHaveBeenCalledWith(
			expect.objectContaining({
				eventName: "notificacion.todasLeidas",
				data: { usuarioId: 7 },
			}),
		);
	});
});
