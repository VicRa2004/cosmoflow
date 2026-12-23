import { env } from "@/core/config/env";
import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { AUTH_TOKENS } from "@/modules/auth";
import { EQUIPO_TOKENS } from "@/modules/equipo";
import { ORGANIZACION_TOKENS } from "@/modules/organizacion";
import { PROYECTO_TOKENS } from "@/modules/proyecto";
import { ArchivosTicketService } from "./application/services/ArchivosTicketService";
import { AccesoDestino } from "./application/services/AccesoDestino";
import { MiembrosAmbito } from "./application/services/MiembrosAmbito";
import {
	DescargarArchivoUseCase,
	EliminarArchivoUseCase,
	ObtenerArchivosUseCase,
	SubirArchivoUseCase,
} from "./application/useCases/ArchivosUseCases";
import { ADJUNTO_TOKENS } from "./infrastructure/tokens";
import { LimpiarAdjuntosHuerfanosUseCase } from "./application/useCases/LimpiarAdjuntosHuerfanosUseCase";
import { ObtenerAdjuntoUseCase } from "./application/useCases/ObtenerAdjuntoUseCase";
import { SubirAdjuntoUseCase } from "./application/useCases/SubirAdjuntoUseCase";
import { AdjuntoController } from "./infrastructure/http/controllers/AdjuntoController";
import { ArchivoController } from "./infrastructure/http/controllers/ArchivoController";
import { AdjuntoRouter } from "./infrastructure/http/routes/AdjuntoRouter";
import { ArchivoRouter } from "./infrastructure/http/routes/ArchivoRouter";
import { PrismaAdjuntoRepository } from "./infrastructure/repository/PrismaAdjuntoRepository";

const repo = new PrismaAdjuntoRepository();

export const adjuntoModule: AppModule = {
	register(container) {
		container.set(
			ADJUNTO_TOKENS.CompartirAdjuntos,
			() => new PrismaAdjuntoRepository(),
		);
		container.set(
			ADJUNTO_TOKENS.ArchivosTicket,
			() =>
				new ArchivosTicketService(
					repo,
					container.get(TOKENS.Almacenamiento),
					env.ADJUNTO_MAX_MB * 1024 * 1024,
				),
		);
	},
	mount(app, container) {
		const almacenamiento = container.get(TOKENS.Almacenamiento);
		const eventBus = container.get(TOKENS.EventBus);
		for (const evento of ["equipo.eliminado", "proyecto.eliminado"]) {
			eventBus.subscribe(evento, (e) => {
				const { organizacionId, ...grupo } = e.data as {
					organizacionId: number;
				} & ({ equipoId: number } | { proyectoId: number });
				return repo.pasarAOrganizacion(organizacionId, grupo);
			});
		}
		const miembros = new MiembrosAmbito(
			container.get(EQUIPO_TOKENS.TareasEquipo),
			container.get(PROYECTO_TOKENS.TareasProyecto),
			container.get(ORGANIZACION_TOKENS.TareasOrganizacion),
		);
		const router = new AdjuntoRouter(
			container.get(AUTH_TOKENS.AuthMiddleware),
			container.get(TOKENS.PermisoGuard),
			new AdjuntoController({
				subir: new SubirAdjuntoUseCase(repo, almacenamiento, miembros),
				obtener: new ObtenerAdjuntoUseCase(repo, almacenamiento, miembros),
			}),
		);
		app.route("/api/adjuntos", router.router);

		const acceso = new AccesoDestino(
			container.get(ADJUNTO_TOKENS.TareasVisibles),
			container.get(ADJUNTO_TOKENS.NotasVisibles),
		);
		const maxBytes = env.ADJUNTO_MAX_MB * 1024 * 1024;
		const archivos = {
			subir: new SubirArchivoUseCase(repo, almacenamiento, acceso, maxBytes),
			obtenerTodos: new ObtenerArchivosUseCase(repo, acceso),
			descargar: new DescargarArchivoUseCase(repo, almacenamiento, acceso),
			eliminar: new EliminarArchivoUseCase(repo, almacenamiento, acceso),
		};
		for (const [recurso, destino] of [
			["tareas", (id: number) => ({ tareaId: id })],
			["notas", (id: number) => ({ notaId: id })],
		] as const) {
			app.route(
				`/api/${recurso}`,
				new ArchivoRouter(
					container.get(AUTH_TOKENS.AuthMiddleware),
					container.get(TOKENS.PermisoGuard),
					new ArchivoController(destino, archivos),
					recurso,
					maxBytes,
				).router,
			);
		}
	},
	onStart(container) {
		const limpiar = new LimpiarAdjuntosHuerfanosUseCase(
			repo,
			container.get(TOKENS.Almacenamiento),
		);
		container
			.get(TOKENS.Scheduler)
			.programar("adjunto.limpiar-huerfanos", 60 * 60 * 1000, async () => {
				await limpiar.ejecutar();
			});
		return undefined;
	},
};
