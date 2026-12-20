import { env } from "@/core/config/env";
import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { AUTH_TOKENS } from "@/modules/auth";
import { ORGANIZACION_TOKENS } from "@/modules/organizacion";
import { PROYECTO_TOKENS } from "@/modules/proyecto";
import { ActualizarReleaseUseCase } from "./application/useCases/ActualizarReleaseUseCase";
import { CrearReleaseUseCase } from "./application/useCases/CrearReleaseUseCase";
import { DescargarArtefactoUseCase } from "./application/useCases/DescargarArtefactoUseCase";
import { EliminarArtefactoUseCase } from "./application/useCases/EliminarArtefactoUseCase";
import { EliminarReleaseUseCase } from "./application/useCases/EliminarReleaseUseCase";
import { ObtenerReleasesUseCase } from "./application/useCases/ObtenerReleasesUseCase";
import { ObtenerReleaseUseCase } from "./application/useCases/ObtenerReleaseUseCase";
import { SubirArtefactoUseCase } from "./application/useCases/SubirArtefactoUseCase";
import { VerificadorAccesoProyecto } from "./application/useCases/verificarAccesoProyecto";
import { ArtefactoReleaseController } from "./infrastructure/http/controllers/ArtefactoReleaseController";
import { ReleaseController } from "./infrastructure/http/controllers/ReleaseController";
import { ReleaseRouter } from "./infrastructure/http/routes/ReleaseRouter";
import { PrismaReleaseRepository } from "./infrastructure/repository/PrismaReleaseRepository";

export const releaseModule: AppModule = {
	mount(app, container) {
		const repo = new PrismaReleaseRepository();
		const almacenamiento = container.get(TOKENS.Almacenamiento);
		const acceso = new VerificadorAccesoProyecto(
			container.get(PROYECTO_TOKENS.TareasProyecto),
			container.get(ORGANIZACION_TOKENS.AccesoOrganizacion),
			repo,
		);
		const maxBytes = env.RELEASE_ARTEFACTO_MAX_MB * 1024 * 1024;

		app.route(
			"/api/organizaciones/:organizacionId/proyectos/:proyectoId/releases",
			new ReleaseRouter(
				container.get(AUTH_TOKENS.AuthMiddleware),
				container.get(TOKENS.PermisoGuard),
				new ReleaseController({
					obtenerTodos: new ObtenerReleasesUseCase(repo, acceso),
					obtenerUno: new ObtenerReleaseUseCase(repo, acceso),
					crear: new CrearReleaseUseCase(repo, acceso),
					actualizar: new ActualizarReleaseUseCase(repo, acceso),
					eliminar: new EliminarReleaseUseCase(repo, almacenamiento, acceso),
				}),
				new ArtefactoReleaseController({
					subir: new SubirArtefactoUseCase(
						repo,
						almacenamiento,
						acceso,
						maxBytes,
					),
					descargar: new DescargarArtefactoUseCase(
						repo,
						almacenamiento,
						acceso,
					),
					eliminar: new EliminarArtefactoUseCase(repo, almacenamiento, acceso),
				}),
				maxBytes,
			).router,
		);
	},
};
