import { env } from "@/core/config/env";
import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { ADJUNTO_TOKENS } from "@/modules/adjunto";
import { AUTH_TOKENS } from "@/modules/auth";
import { ORGANIZACION_TOKENS } from "@/modules/organizacion";
import { TAREA_TOKENS } from "@/modules/tarea";
import { AccesoTickets } from "./application/services/AccesoTickets";
import { ArchivosTicketUseCases } from "./application/useCases/ArchivosTicketUseCases";
import {
	ActualizarTicketUseCase,
	CerrarTicketsResueltosUseCase,
	CerrarTicketUseCase,
	ReabrirTicketUseCase,
	ResponderTicketUseCase,
} from "./application/useCases/CambiarTicketUseCases";
import {
	ObtenerAccesosClienteUseCase,
	ObtenerTicketsUseCase,
	ObtenerTicketUseCase,
} from "./application/useCases/ConsultarTicketsUseCases";
import { CategoriasTicketUseCases } from "./application/useCases/CategoriasTicketUseCases";
import { CrearTicketUseCase } from "./application/useCases/CrearTicketUseCase";
import { TareasTicketUseCases } from "./application/useCases/TareasTicketUseCases";
import { AccesosClienteController } from "./infrastructure/http/controllers/AccesosClienteController";
import { CategoriaTicketController } from "./infrastructure/http/controllers/CategoriaTicketController";
import { ExtrasTicketController } from "./infrastructure/http/controllers/ExtrasTicketController";
import { TicketController } from "./infrastructure/http/controllers/TicketController";
import { AccesosClienteRouter } from "./infrastructure/http/routes/AccesosClienteRouter";
import { CategoriaTicketRouter } from "./infrastructure/http/routes/CategoriaTicketRouter";
import { TicketRouter } from "./infrastructure/http/routes/TicketRouter";
import { PrismaTicketRepository } from "./infrastructure/repository/PrismaTicketRepository";

const repo = new PrismaTicketRepository();

export const ticketModule: AppModule = {
	mount(app, container) {
		const uow = container.get(TOKENS.UnitOfWork);
		const eventBus = container.get(TOKENS.EventBus);
		const acceso = new AccesoTickets(
			container.get(ORGANIZACION_TOKENS.AccesoOrganizacion),
			repo,
		);
		const tareas = container.get(TAREA_TOKENS.TareasTicket);
		const router = new TicketRouter(
			container.get(AUTH_TOKENS.AuthMiddleware),
			container.get(TOKENS.PermisoGuard),
			new TicketController({
				crear: new CrearTicketUseCase(acceso, repo, uow, eventBus),
				obtenerTodos: new ObtenerTicketsUseCase(acceso, repo),
				obtenerUno: new ObtenerTicketUseCase(acceso, repo, tareas),
				actualizar: new ActualizarTicketUseCase(acceso, repo, uow, eventBus),
				responder: new ResponderTicketUseCase(acceso, repo, uow, eventBus),
				cerrar: new CerrarTicketUseCase(acceso, repo, uow, eventBus),
				reabrir: new ReabrirTicketUseCase(acceso, repo, uow, eventBus),
			}),
			new ExtrasTicketController(
				new ArchivosTicketUseCases(
					acceso,
					repo,
					container.get(ADJUNTO_TOKENS.ArchivosTicket),
				),
				new TareasTicketUseCases(acceso, repo, tareas, uow, env.APP_URL),
			),
			env.ADJUNTO_MAX_MB * 1024 * 1024,
		);
		app.route("/api/organizaciones/:organizacionId/tickets", router.router);
		app.route(
			"/api/organizaciones/:organizacionId/categorias-ticket",
			new CategoriaTicketRouter(
				container.get(AUTH_TOKENS.AuthMiddleware),
				container.get(TOKENS.PermisoGuard),
				new CategoriaTicketController(
					new CategoriasTicketUseCases(acceso, repo, uow),
				),
			).router,
		);
		app.route(
			"/api/tickets",
			new AccesosClienteRouter(
				container.get(AUTH_TOKENS.AuthMiddleware),
				container.get(TOKENS.PermisoGuard),
				new AccesosClienteController(new ObtenerAccesosClienteUseCase(repo)),
			).router,
		);
	},
	onStart(container) {
		const cerrar = new CerrarTicketsResueltosUseCase(
			repo,
			container.get(TOKENS.UnitOfWork),
			container.get(TOKENS.EventBus),
		);
		container
			.get(TOKENS.Scheduler)
			.programar("ticket.cerrar-resueltos", 60 * 60 * 1000, () =>
				cerrar.ejecutar(),
			);
		return undefined;
	},
};
