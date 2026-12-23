import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { ADJUNTO_TOKENS } from "@/modules/adjunto";
import { AUTH_TOKENS } from "@/modules/auth";
import { PROYECTO_TOKENS } from "@/modules/proyecto";
import { CarpetasNota } from "./application/services/CarpetasNota";
import { HistorialNota } from "./application/services/HistorialNota";
import { ProyectosNota } from "./application/services/ProyectosNota";
import { ActualizarCarpetaUseCase } from "./application/useCases/ActualizarCarpetaUseCase";
import { ActualizarNotaUseCase } from "./application/useCases/ActualizarNotaUseCase";
import { CrearCarpetaUseCase } from "./application/useCases/CrearCarpetaUseCase";
import { CrearNotaUseCase } from "./application/useCases/CrearNotaUseCase";
import { DuplicarNotaUseCase } from "./application/useCases/DuplicarNotaUseCase";
import { EliminarCarpetaUseCase } from "./application/useCases/EliminarCarpetaUseCase";
import { EliminarNotaDefinitivoUseCase } from "./application/useCases/EliminarNotaDefinitivoUseCase";
import { EliminarNotaUseCase } from "./application/useCases/EliminarNotaUseCase";
import { ImportarNotasUseCase } from "./application/useCases/ImportarNotasUseCase";
import { ObtenerCarpetasUseCase } from "./application/useCases/ObtenerCarpetasUseCase";
import { ObtenerEnlacesEntrantesUseCase } from "./application/useCases/ObtenerEnlacesEntrantesUseCase";
import { ObtenerIndiceNotasUseCase } from "./application/useCases/ObtenerIndiceNotasUseCase";
import { ObtenerNotaUseCase } from "./application/useCases/ObtenerNotaUseCase";
import { ObtenerNotasUseCase } from "./application/useCases/ObtenerNotasUseCase";
import {
	DIAS_PAPELERA_NOTAS,
	ObtenerPapeleraNotasUseCase,
} from "./application/useCases/ObtenerPapeleraNotasUseCase";
import { RestaurarNotaUseCase } from "./application/useCases/RestaurarNotaUseCase";
import {
	ObtenerVersionesNotaUseCase,
	ObtenerVersionNotaUseCase,
	RestaurarVersionNotaUseCase,
} from "./application/useCases/VersionesNotaUseCases";
import { CarpetaController } from "./infrastructure/http/controllers/CarpetaController";
import { NotaController } from "./infrastructure/http/controllers/NotaController";
import { PapeleraNotaController } from "./infrastructure/http/controllers/PapeleraNotaController";
import { VersionNotaController } from "./infrastructure/http/controllers/VersionNotaController";
import { CarpetaRouter } from "./infrastructure/http/routes/CarpetaRouter";
import { NotaRouter } from "./infrastructure/http/routes/NotaRouter";
import { PrismaCarpetaNotaRepository } from "./infrastructure/repository/PrismaCarpetaNotaRepository";
import { PrismaNotaRepository } from "./infrastructure/repository/PrismaNotaRepository";
import { PrismaNotaVersionRepository } from "./infrastructure/repository/PrismaNotaVersionRepository";
import { NotasDesvinculadasProyectoEvent } from "./domain/event/NotaEventos";
import { NotaNoEncontradaError } from "./domain/error/NotaNoEncontradaError";

const repo = new PrismaNotaRepository();

export const notaModule: AppModule = {
	register(container) {
		// Quien ve la nota ve sus archivos adjuntos (módulo `adjunto`).
		container.set(ADJUNTO_TOKENS.NotasVisibles, () => {
			const proyectos = new ProyectosNota(
				repo,
				container.get(PROYECTO_TOKENS.TareasProyecto),
			);
			return {
				ve: (usuarioId, id) =>
					proyectos.buscarVisible(usuarioId, id).then(
						() => true,
						(error) => {
							if (error instanceof NotaNoEncontradaError) return false;
							throw error;
						},
					),
			};
		});
	},
	mount(app, container) {
		const eventBus = container.get(TOKENS.EventBus);
		// Idempotente: la reentrega del outbox ya no encuentra notas del proyecto.
		eventBus.subscribe("proyecto.eliminado", async (e) => {
			const desvinculadas = await repo.hacerPersonales(
				(e.data as { proyectoId: number }).proyectoId,
			);
			if (desvinculadas) {
				await eventBus.publish(
					new NotasDesvinculadasProyectoEvent({
						organizacionAnteriorId: desvinculadas.organizacionId,
						usuarioIds: desvinculadas.usuarioIds,
					}),
				);
			}
		});
		const proyectos = new ProyectosNota(
			repo,
			container.get(PROYECTO_TOKENS.TareasProyecto),
		);
		const versionRepo = new PrismaNotaVersionRepository();
		const historial = new HistorialNota(versionRepo);
		const uow = container.get(TOKENS.UnitOfWork);
		const carpetaRepo = new PrismaCarpetaNotaRepository();
		const carpetas = new CarpetasNota(carpetaRepo, proyectos);
		const auth = container.get(AUTH_TOKENS.AuthMiddleware);
		const guard = container.get(TOKENS.PermisoGuard);
		const router = new NotaRouter(
			auth,
			guard,
			new NotaController({
				crear: new CrearNotaUseCase(repo, proyectos, eventBus),
				obtenerTodos: new ObtenerNotasUseCase(repo, proyectos),
				obtenerIndice: new ObtenerIndiceNotasUseCase(repo, proyectos),
				obtenerUno: new ObtenerNotaUseCase(proyectos),
				actualizar: new ActualizarNotaUseCase(
					repo,
					proyectos,
					historial,
					eventBus,
					uow,
				),
				eliminar: new EliminarNotaUseCase(repo, proyectos, eventBus),
				duplicar: new DuplicarNotaUseCase(repo, proyectos, eventBus),
				importar: new ImportarNotasUseCase(
					repo,
					carpetaRepo,
					proyectos,
					uow,
					eventBus,
				),
				enlacesEntrantes: new ObtenerEnlacesEntrantesUseCase(repo, proyectos),
			}),
			new PapeleraNotaController({
				obtenerTodos: new ObtenerPapeleraNotasUseCase(repo),
				restaurar: new RestaurarNotaUseCase(repo, proyectos, eventBus),
				eliminar: new EliminarNotaDefinitivoUseCase(repo, proyectos, eventBus),
			}),
			new VersionNotaController({
				obtenerTodas: new ObtenerVersionesNotaUseCase(versionRepo, proyectos),
				obtenerUna: new ObtenerVersionNotaUseCase(versionRepo, proyectos),
				restaurar: new RestaurarVersionNotaUseCase(
					repo,
					versionRepo,
					historial,
					proyectos,
					eventBus,
					uow,
				),
			}),
		);
		app.route("/api/notas", router.router);
		app.route(
			"/api/carpetas",
			new CarpetaRouter(
				auth,
				guard,
				new CarpetaController({
					crear: new CrearCarpetaUseCase(
						carpetaRepo,
						proyectos,
						carpetas,
						eventBus,
					),
					obtenerTodos: new ObtenerCarpetasUseCase(carpetaRepo, proyectos),
					actualizar: new ActualizarCarpetaUseCase(
						carpetaRepo,
						carpetas,
						eventBus,
					),
					eliminar: new EliminarCarpetaUseCase(carpetaRepo, carpetas, eventBus),
				}),
			).router,
		);
	},
	onStart(container) {
		container
			.get(TOKENS.Scheduler)
			.programar("nota.purgar-papelera", 60 * 60 * 1000, async () => {
				await repo.purgarEliminadas(
					new Date(Date.now() - DIAS_PAPELERA_NOTAS * 24 * 60 * 60 * 1000),
				);
			});
		return undefined;
	},
};
