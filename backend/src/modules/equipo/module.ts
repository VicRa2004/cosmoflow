import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { AUTH_TOKENS } from "@/modules/auth";
import { ORGANIZACION_TOKENS } from "@/modules/organizacion";
import { TareasEquipoService } from "./application/services/TareasEquipoService";
import { SalidaMiembroEquipos } from "./application/services/SalidaMiembroEquipos";
import { CambiarAvatarEquipoUseCase } from "./application/useCases/CambiarAvatarEquipoUseCase";
import { ObtenerAvatarEquipoUseCase } from "./application/useCases/ObtenerAvatarEquipoUseCase";
import { AvatarEquipoController } from "./infrastructure/http/controllers/AvatarEquipoController";
import { ActualizarEquipoUseCase } from "./application/useCases/ActualizarEquipoUseCase";
import { CambiarDelegadosUseCase } from "./application/useCases/CambiarDelegadosUseCase";
import { CrearEquipoUseCase } from "./application/useCases/CrearEquipoUseCase";
import { EliminarEquipoUseCase } from "./application/useCases/EliminarEquipoUseCase";
import { ObtenerEquipoUseCase } from "./application/useCases/ObtenerEquipoUseCase";
import { ObtenerEquiposUseCase } from "./application/useCases/ObtenerEquiposUseCase";
import { EquipoController } from "./infrastructure/http/controllers/EquipoController";
import { EquipoRouter } from "./infrastructure/http/routes/EquipoRouter";
import { EQUIPO_TOKENS } from "./infrastructure/tokens";
import { PrismaEquipoRepository } from "./infrastructure/repository/PrismaEquipoRepository";

export const equipoModule: AppModule = {
	register(container) {
		// Sustituye al de `organizacion`, que no bloquea (RN-26).
		container.set(
			ORGANIZACION_TOKENS.SalidaMiembro,
			() => new SalidaMiembroEquipos(new PrismaEquipoRepository()),
		);
		container.set(
			EQUIPO_TOKENS.TareasEquipo,
			() =>
				new TareasEquipoService(
					new PrismaEquipoRepository(),
					container.get(ORGANIZACION_TOKENS.AccesoOrganizacion),
				),
		);
		container.set(EQUIPO_TOKENS.BajaEquipo, () => ({
			comprobar: async () => {},
		}));
	},
	mount(app, container) {
		const repo = new PrismaEquipoRepository();
		const acceso = container.get(ORGANIZACION_TOKENS.AccesoOrganizacion);
		const eventBus = container.get(TOKENS.EventBus);
		const uow = container.get(TOKENS.UnitOfWork);
		const almacenamiento = container.get(TOKENS.Almacenamiento);
		app.route(
			"/api/organizaciones/:organizacionId/equipos",
			new EquipoRouter(
				container.get(AUTH_TOKENS.AuthMiddleware),
				container.get(TOKENS.PermisoGuard),
				new EquipoController({
					obtenerTodos: new ObtenerEquiposUseCase(repo, acceso),
					obtenerUno: new ObtenerEquipoUseCase(repo, acceso),
					crear: new CrearEquipoUseCase(repo, acceso),
					actualizar: new ActualizarEquipoUseCase(repo, acceso, eventBus, uow),
					delegados: new CambiarDelegadosUseCase(repo, acceso),
					eliminar: new EliminarEquipoUseCase(
						repo,
						acceso,
						container.get(EQUIPO_TOKENS.BajaEquipo),
						eventBus,
						uow,
					),
				}),
				new AvatarEquipoController({
					cambiar: new CambiarAvatarEquipoUseCase(repo, acceso, almacenamiento),
					obtener: new ObtenerAvatarEquipoUseCase(repo, acceso, almacenamiento),
				}),
			).router,
		);
	},
};
