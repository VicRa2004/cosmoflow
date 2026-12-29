import { prisma } from "@/core/config/prisma";
import type { Destinatario } from "../../domain/CanalNotificacion";
import type { Preferencia } from "../../domain/catalogo";
import type {
	NotificacionRepository,
	TareaDelDia,
	TareaPorVencer,
	TicketNotificable,
	TicketPorAutocerrar,
} from "../../domain/repository/NotificacionRepository";

export class PrismaNotificacionRepository implements NotificacionRepository {
	async preferencias(usuarioId: number): Promise<Preferencia[]> {
		const filas = await prisma.preferenciaNotificacion.findMany({
			where: { usuarioId },
		});
		// `evento` y `canal` solo se escriben validados contra el catálogo.
		return filas.map(({ evento, canal, activo }) => ({
			evento,
			canal,
			activo,
		})) as Preferencia[];
	}

	async guardarPreferencias(
		usuarioId: number,
		preferencias: Preferencia[],
	): Promise<void> {
		await prisma.$transaction(
			preferencias.map(({ evento, canal, activo }) =>
				prisma.preferenciaNotificacion.upsert({
					where: { usuarioId_evento_canal: { usuarioId, evento, canal } },
					create: { usuarioId, evento, canal, activo },
					update: { activo },
				}),
			),
		);
	}

	async preferenciasOrganizacion(
		organizacionId: number,
	): Promise<Preferencia[]> {
		const filas = await prisma.preferenciaNotificacionOrganizacion.findMany({
			where: { organizacionId },
		});
		return filas.map(({ evento, canal, activo }) => ({
			evento,
			canal,
			activo,
		})) as Preferencia[];
	}

	async guardarPreferenciasOrganizacion(
		organizacionId: number,
		preferencias: Preferencia[],
	): Promise<void> {
		await prisma.$transaction(
			preferencias.map(({ evento, canal, activo }) =>
				prisma.preferenciaNotificacionOrganizacion.upsert({
					where: {
						organizacionId_evento_canal: { organizacionId, evento, canal },
					},
					create: { organizacionId, evento, canal, activo },
					update: { activo },
				}),
			),
		);
	}

	async destinatarios(usuarioIds: number[]): Promise<Destinatario[]> {
		const usuarios = await prisma.usuario.findMany({
			where: { id: { in: usuarioIds }, isActivo: true, deletedAt: null },
			select: {
				id: true,
				email: true,
				nombre: true,
				vinculoTelegram: { select: { chatId: true } },
				dispositivosPush: { select: { token: true } },
			},
		});
		return usuarios.map(
			({ id, email, nombre, vinculoTelegram, dispositivosPush }) => ({
				usuarioId: id,
				email,
				nombre,
				telegramChatId: vinculoTelegram?.chatId ?? null,
				pushTokens: dispositivosPush.map((d) => d.token),
			}),
		);
	}

	async tarea(tareaId: number) {
		const tarea = await prisma.tarea.findFirst({
			where: { id: tareaId, deletedAt: null },
			select: {
				titulo: true,
				organizacionId: true,
				usuarioId: true,
				responsables: { select: { usuarioId: true } },
			},
		});
		if (!tarea) return null;
		const { responsables, ...resto } = tarea;
		return { ...resto, responsableIds: responsables.map((r) => r.usuarioId) };
	}

	async tareasPorVencer(dias: string[]): Promise<TareaPorVencer[]> {
		const tareas = await prisma.tarea.findMany({
			where: {
				deletedAt: null,
				estado: { in: ["pendiente", "en_progreso"] },
				fechaVencimiento: { in: dias.map((dia) => new Date(dia)) },
			},
			select: {
				id: true,
				titulo: true,
				fechaVencimiento: true,
				organizacionId: true,
				usuarioId: true,
				responsables: { select: { usuarioId: true } },
			},
		});
		return tareas.map(({ fechaVencimiento, responsables, ...tarea }) => ({
			...tarea,
			// `@db.Date` llega como medianoche UTC: el día ISO es su parte de fecha.
			fechaVencimiento: (fechaVencimiento as Date).toISOString().slice(0, 10),
			responsableIds: responsables.map((r) => r.usuarioId),
		}));
	}

	async usuariosConResumenDiario(): Promise<number[]> {
		const filas = await prisma.preferenciaNotificacion.findMany({
			where: { evento: "resumenDiario", activo: true },
			select: { usuarioId: true },
			distinct: ["usuarioId"],
		});
		return filas.map((f) => f.usuarioId);
	}

	async tareasDelDia(usuarioId: number, hoy: string): Promise<TareaDelDia[]> {
		const dia = new Date(hoy);
		const tareas = await prisma.tarea.findMany({
			where: {
				deletedAt: null,
				estado: { in: ["pendiente", "en_progreso"] },
				AND: [
					{
						OR: [
							{ usuarioId, organizacionId: null },
							{ responsables: { some: { usuarioId } } },
						],
					},
					{ OR: [{ fechaVencimiento: { lte: dia } }, { fechaInicio: dia }] },
				],
			},
			select: {
				id: true,
				titulo: true,
				fechaInicio: true,
				fechaVencimiento: true,
			},
			orderBy: [{ fechaVencimiento: "asc" }, { id: "asc" }],
		});
		// `@db.Date` llega como medianoche UTC: el día ISO es su parte de fecha.
		const aDia = (fecha: Date | null) =>
			fecha?.toISOString().slice(0, 10) ?? null;
		return tareas.map((t) => ({
			...t,
			fechaInicio: aDia(t.fechaInicio),
			fechaVencimiento: aDia(t.fechaVencimiento),
		}));
	}

	async ticket(ticketId: number): Promise<TicketNotificable | null> {
		return prisma.ticket.findFirst({
			where: { id: ticketId, organizacion: { deletedAt: null } },
			select: {
				id: true,
				organizacionId: true,
				numero: true,
				titulo: true,
				estado: true,
				proyectoId: true,
				creadoPorId: true,
				asignadoAId: true,
				resueltoEn: true,
			},
		});
	}

	async mensajeTicket(
		ticketId: number,
		mensajeId: number,
	): Promise<{ interno: boolean; autorId: number | null } | null> {
		return prisma.ticketMensaje.findFirst({
			where: { id: mensajeId, ticketId },
			select: { interno: true, autorId: true },
		});
	}

	async staffTickets(
		organizacionId: number,
		proyectoId: number | null,
	): Promise<number[]> {
		const miembros = await prisma.miembroOrganizacion.findMany({
			where: {
				organizacionId,
				tipo: "interno",
				organizacion: { deletedAt: null },
				usuario: { isActivo: true, deletedAt: null },
				OR: [
					{ isAdmin: true },
					{
						roles: {
							some: {
								rol: {
									deletedAt: null,
									permisos: { hasSome: ["tickets:ver", "tickets:gestionar"] },
								},
							},
						},
					},
				],
				...(proyectoId !== null
					? {
							AND: [
								{
									OR: [
										{
											proyectos: {
												some: { proyectoId, proyecto: { deletedAt: null } },
											},
										},
										{
											equipos: {
												some: {
													equipo: {
														deletedAt: null,
														proyectos: {
															some: {
																proyectoId,
																proyecto: { deletedAt: null },
															},
														},
													},
												},
											},
										},
									],
								},
							],
						}
					: {}),
			},
			select: { usuarioId: true },
		});
		return [...new Set(miembros.map((m) => m.usuarioId))];
	}

	async tienePermisoTickets(
		usuarioId: number,
		organizacionId: number,
	): Promise<boolean> {
		const total = await prisma.miembroOrganizacion.count({
			where: {
				organizacionId,
				usuarioId,
				tipo: "interno",
				organizacion: { deletedAt: null },
				usuario: { isActivo: true, deletedAt: null },
				OR: [
					{ isAdmin: true },
					{
						roles: {
							some: {
								rol: {
									deletedAt: null,
									permisos: { hasSome: ["tickets:ver", "tickets:gestionar"] },
								},
							},
						},
					},
				],
			},
		});
		return total > 0;
	}

	async clienteActivoParaTicket(
		usuarioId: number,
		organizacionId: number,
		proyectoId: number | null,
	): Promise<boolean> {
		const total = await prisma.miembroOrganizacion.count({
			where: {
				organizacionId,
				usuarioId,
				tipo: "cliente",
				organizacion: { deletedAt: null },
				usuario: { isActivo: true, deletedAt: null },
				...(proyectoId !== null
					? {
							accesosCliente: {
								some: { proyectoId, proyecto: { deletedAt: null } },
							},
						}
					: {}),
			},
		});
		return total > 0;
	}

	async ticketsPorAutocerrar(
		resueltoAntesDe: Date,
		resueltoDespuesDe: Date,
	): Promise<TicketPorAutocerrar[]> {
		const filas = await prisma.ticket.findMany({
			where: {
				estado: "resuelto",
				resueltoEn: { lte: resueltoAntesDe, gt: resueltoDespuesDe },
				creadoPorId: { not: null },
				organizacion: { deletedAt: null },
			},
			select: {
				id: true,
				organizacionId: true,
				numero: true,
				titulo: true,
				proyectoId: true,
				creadoPorId: true,
				resueltoEn: true,
			},
		});
		return filas.flatMap((t) =>
			t.creadoPorId !== null && t.resueltoEn !== null
				? [{ ...t, creadoPorId: t.creadoPorId, resueltoEn: t.resueltoEn }]
				: [],
		);
	}

	async registrarEnvio(clave: string): Promise<boolean> {
		const { count } = await prisma.notificacionEnviada.createMany({
			data: [{ clave }],
			skipDuplicates: true,
		});
		return count === 1;
	}

	async anularEnvio(clave: string): Promise<void> {
		await prisma.notificacionEnviada.deleteMany({ where: { clave } });
	}

	async purgarEnvios(antesDe: Date): Promise<void> {
		await prisma.notificacionEnviada.deleteMany({
			where: { enviadaEn: { lt: antesDe } },
		});
	}
}
