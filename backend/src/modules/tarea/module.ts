import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import type { DependencyContainer } from "@/core/shared/infrastructure/di/DependencyContainer";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { ADJUNTO_TOKENS } from "@/modules/adjunto";
import { env } from "@/core/config/env";
import { AUTH_TOKENS } from "@/modules/auth";
import { EQUIPO_TOKENS } from "@/modules/equipo";
import { ORGANIZACION_TOKENS } from "@/modules/organizacion";
import { PROYECTO_TOKENS } from "@/modules/proyecto";
import { TareasTicketService } from "./application/services/TareasTicketService";
import { TAREA_TOKENS } from "./infrastructure/tokens";
import { ReubicarTareas } from "./application/subscribers/ReubicarTareas";
import { ContextosTarea } from "./application/services/ContextosTarea";
import { AccionLoteTareasUseCase } from "./application/useCases/AccionLoteTareasUseCase";
import { DuplicarTareaUseCase } from "./application/useCases/DuplicarTareaUseCase";
import { EliminarLoteTareasUseCase } from "./application/useCases/EliminarLoteTareasUseCase";
import { MoverTareaUseCase } from "./application/useCases/MoverTareaUseCase";
import { buscarTareaVisible } from "./application/useCases/buscarTareaVisible";
import { TareaNoEncontradaError } from "./domain/error/TareaNoEncontradaError";
import { ActualizarComentarioUseCase } from "./application/useCases/ActualizarComentarioUseCase";
import { ActualizarTareaUseCase } from "./application/useCases/ActualizarTareaUseCase";
import { CrearComentarioUseCase } from "./application/useCases/CrearComentarioUseCase";
import { EliminarComentarioUseCase } from "./application/useCases/EliminarComentarioUseCase";
import { ObtenerActividadOrganizacionUseCase } from "./application/useCases/ObtenerActividadOrganizacionUseCase";
import { ObtenerActividadTareaUseCase } from "./application/useCases/ObtenerActividadTareaUseCase";
import { ObtenerComentariosUseCase } from "./application/useCases/ObtenerComentariosUseCase";
import { CrearTareaUseCase } from "./application/useCases/CrearTareaUseCase";
import { EliminarTareaDefinitivoUseCase } from "./application/useCases/EliminarTareaDefinitivoUseCase";
import { EliminarTareaUseCase } from "./application/useCases/EliminarTareaUseCase";
import {
	DIAS_PAPELERA_TAREAS,
	ObtenerPapeleraTareasUseCase,
} from "./application/useCases/ObtenerPapeleraTareasUseCase";
import { RestaurarTareaUseCase } from "./application/useCases/RestaurarTareaUseCase";
import { GenerarSuscripcionCalendarioUseCase } from "./application/useCases/GenerarSuscripcionCalendarioUseCase";
import { ObtenerFeedCalendarioUseCase } from "./application/useCases/ObtenerFeedCalendarioUseCase";
import { ObtenerSuscripcionCalendarioUseCase } from "./application/useCases/ObtenerSuscripcionCalendarioUseCase";
import { RevocarSuscripcionCalendarioUseCase } from "./application/useCases/RevocarSuscripcionCalendarioUseCase";
import { CalendarioController } from "./infrastructure/http/controllers/CalendarioController";
import { CalendarioRouter } from "./infrastructure/http/routes/CalendarioRouter";
import { PrismaSuscripcionCalendarioRepository } from "./infrastructure/repository/PrismaSuscripcionCalendarioRepository";
import { ActualizarPlantillaUseCase } from "./application/useCases/plantillas/ActualizarPlantillaUseCase";
import { CrearPlantillaUseCase } from "./application/useCases/plantillas/CrearPlantillaUseCase";
import { EliminarPlantillaUseCase } from "./application/useCases/plantillas/EliminarPlantillaUseCase";
import { ObtenerPlantillasUseCase } from "./application/useCases/plantillas/ObtenerPlantillasUseCase";
import { PlantillaTareaController } from "./infrastructure/http/controllers/PlantillaTareaController";
import { PlantillaTareaRouter } from "./infrastructure/http/routes/PlantillaTareaRouter";
import { PrismaPlantillaTareaRepository } from "./infrastructure/repository/PrismaPlantillaTareaRepository";
import { ObtenerCalendarioUseCase } from "./application/useCases/ObtenerCalendarioUseCase";
import { ObtenerEstadisticasTareasUseCase } from "./application/useCases/ObtenerEstadisticasTareasUseCase";
import { ObtenerMetricasTareasUseCase } from "./application/useCases/ObtenerMetricasTareasUseCase";
import { MetricasTareaController } from "./infrastructure/http/controllers/MetricasTareaController";
import { PrismaMetricasTareaRepository } from "./infrastructure/repository/PrismaMetricasTareaRepository";
import { ObtenerTareaUseCase } from "./application/useCases/ObtenerTareaUseCase";
import { ObtenerPendientesUseCase } from "./application/useCases/ObtenerPendientesUseCase";
import { ObtenerTareasUseCase } from "./application/useCases/ObtenerTareasUseCase";
import { ComentarioTareaController } from "./infrastructure/http/controllers/ComentarioTareaController";
import { PapeleraTareaController } from "./infrastructure/http/controllers/PapeleraTareaController";
import { ComentarioTareaRouter } from "./infrastructure/http/routes/ComentarioTareaRouter";
import { TareaController } from "./infrastructure/http/controllers/TareaController";
import { TareaRouter } from "./infrastructure/http/routes/TareaRouter";
import { PrismaActividadTareaRepository } from "./infrastructure/repository/PrismaActividadTareaRepository";
import { PrismaComentarioTareaRepository } from "./infrastructure/repository/PrismaComentarioTareaRepository";
import { PrismaTareaRepository } from "./infrastructure/repository/PrismaTareaRepository";

const repo = new PrismaTareaRepository();

const contextosDe = (container: DependencyContainer) =>
	new ContextosTarea(
		container.get(EQUIPO_TOKENS.TareasEquipo),
		container.get(PROYECTO_TOKENS.TareasProyecto),
		container.get(ORGANIZACION_TOKENS.TareasOrganizacion),
	);

export const tareaModule: AppModule = {
	register(container) {
		container.set(TAREA_TOKENS.TareasTicket, () => {
			const contextos = contextosDe(container);
			return new TareasTicketService(
				repo,
				contextos,
				new CrearTareaUseCase(
					repo,
					contextos,
					container.get(TOKENS.EventBus),
					container.get(TOKENS.UnitOfWork),
				),
			);
		});
		// Quien ve la tarea ve sus archivos adjuntos (módulo `adjunto`).
		container.set(ADJUNTO_TOKENS.TareasVisibles, () => {
			const contextos = contextosDe(container);
			return {
				ve: (usuarioId, id) =>
					buscarTareaVisible(repo, contextos, usuarioId, id).then(
						() => true,
						(error) => {
							if (error instanceof TareaNoEncontradaError) return false;
							throw error;
						},
					),
			};
		});
	},
	mount(app, container) {
		const contextos = contextosDe(container);
		const eventBus = container.get(TOKENS.EventBus);
		const uow = container.get(TOKENS.UnitOfWork);
		new ReubicarTareas(eventBus, repo).suscribir();
		const router = new TareaRouter(
			container.get(AUTH_TOKENS.AuthMiddleware),
			container.get(TOKENS.PermisoGuard),
			new TareaController({
				crear: new CrearTareaUseCase(repo, contextos, eventBus, uow),
				obtenerTodos: new ObtenerTareasUseCase(repo, contextos),
				obtenerPendientes: new ObtenerPendientesUseCase(repo),
				calendario: new ObtenerCalendarioUseCase(repo),
				obtenerUno: new ObtenerTareaUseCase(repo, contextos),
				actualizar: new ActualizarTareaUseCase(repo, contextos, eventBus, uow),
				eliminar: new EliminarTareaUseCase(repo, contextos, eventBus, uow),
				duplicar: new DuplicarTareaUseCase(repo, contextos, eventBus, uow),
				accionLote: new AccionLoteTareasUseCase(repo, contextos, eventBus, uow),
				eliminarLote: new EliminarLoteTareasUseCase(
					repo,
					contextos,
					eventBus,
					uow,
				),
				estadisticas: new ObtenerEstadisticasTareasUseCase(repo, contextos),
				mover: new MoverTareaUseCase(
					repo,
					contextos,
					container.get(ADJUNTO_TOKENS.CompartirAdjuntos),
					eventBus,
					uow,
				),
			}),
			new PapeleraTareaController({
				obtenerTodos: new ObtenerPapeleraTareasUseCase(repo),
				restaurar: new RestaurarTareaUseCase(repo, contextos, eventBus, uow),
				eliminar: new EliminarTareaDefinitivoUseCase(repo, contextos),
			}),
			new MetricasTareaController(
				new ObtenerMetricasTareasUseCase(
					contextos,
					new PrismaMetricasTareaRepository(),
				),
			),
		);
		const comentarios = new PrismaComentarioTareaRepository();
		const actividad = new PrismaActividadTareaRepository();
		app.route(
			"/api/tareas",
			new ComentarioTareaRouter(
				container.get(AUTH_TOKENS.AuthMiddleware),
				container.get(TOKENS.PermisoGuard),
				new ComentarioTareaController({
					obtenerTodos: new ObtenerComentariosUseCase(
						repo,
						contextos,
						comentarios,
					),
					crear: new CrearComentarioUseCase(
						repo,
						contextos,
						comentarios,
						eventBus,
						uow,
					),
					actualizar: new ActualizarComentarioUseCase(
						repo,
						contextos,
						comentarios,
						eventBus,
						uow,
					),
					eliminar: new EliminarComentarioUseCase(repo, contextos, comentarios),
					actividad: new ObtenerActividadTareaUseCase(
						repo,
						contextos,
						actividad,
					),
					actividadOrganizacion: new ObtenerActividadOrganizacionUseCase(
						contextos,
						actividad,
					),
				}),
			).router,
		);
		app.route("/api/tareas", router.router);
		const plantillas = new PrismaPlantillaTareaRepository();
		const acceso = container.get(ORGANIZACION_TOKENS.AccesoOrganizacion);
		const plantillaController = new PlantillaTareaController({
			obtenerTodos: new ObtenerPlantillasUseCase(plantillas, acceso),
			crear: new CrearPlantillaUseCase(plantillas, acceso),
			actualizar: new ActualizarPlantillaUseCase(plantillas, acceso),
			eliminar: new EliminarPlantillaUseCase(plantillas, acceso),
		});
		const auth = container.get(AUTH_TOKENS.AuthMiddleware);
		const guard = container.get(TOKENS.PermisoGuard);
		app.route(
			"/api/plantillas",
			new PlantillaTareaRouter(auth, guard, plantillaController).router,
		);
		app.route(
			"/api/organizaciones/:organizacionId/plantillas",
			new PlantillaTareaRouter(auth, guard, plantillaController, true).router,
		);
		const suscripciones = new PrismaSuscripcionCalendarioRepository();
		app.route(
			"/api/calendario",
			new CalendarioRouter(
				container.get(AUTH_TOKENS.AuthMiddleware),
				container.get(TOKENS.PermisoGuard),
				new CalendarioController({
					feed: new ObtenerFeedCalendarioUseCase(suscripciones, repo),
					obtener: new ObtenerSuscripcionCalendarioUseCase(suscripciones),
					generar: new GenerarSuscripcionCalendarioUseCase(
						suscripciones,
						env.APP_URL,
					),
					revocar: new RevocarSuscripcionCalendarioUseCase(suscripciones),
				}),
			).router,
		);
	},
	onStart(container) {
		container
			.get(TOKENS.Scheduler)
			.programar("tarea.purgar-papelera", 60 * 60 * 1000, async () => {
				await repo.purgarEliminadas(
					new Date(Date.now() - DIAS_PAPELERA_TAREAS * 24 * 60 * 60 * 1000),
				);
			});
		return undefined;
	},
};
