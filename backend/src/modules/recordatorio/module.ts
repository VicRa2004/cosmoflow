import { env } from "@/core/config/env";
import type { AppModule } from "@/core/shared/infrastructure/di/AppModule";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { AUTH_TOKENS } from "@/modules/auth";
import { ORGANIZACION_TOKENS } from "@/modules/organizacion";
import { AccesoRecordatorio } from "./application/services/AccesoRecordatorio";
import { DespacharRecordatorios } from "./application/services/DespacharRecordatorios";
import { ActivarRecordatorioUseCase } from "./application/useCases/ActivarRecordatorioUseCase";
import { ActualizarRecordatorioUseCase } from "./application/useCases/ActualizarRecordatorioUseCase";
import { CrearRecordatorioUseCase } from "./application/useCases/CrearRecordatorioUseCase";
import { EliminarRecordatorioDefinitivoUseCase } from "./application/useCases/EliminarRecordatorioDefinitivoUseCase";
import { EliminarRecordatorioUseCase } from "./application/useCases/EliminarRecordatorioUseCase";
import {
	DIAS_PAPELERA_RECORDATORIOS,
	ObtenerPapeleraRecordatoriosUseCase,
} from "./application/useCases/ObtenerPapeleraRecordatoriosUseCase";
import { ObtenerRecordatoriosUseCase } from "./application/useCases/ObtenerRecordatoriosUseCase";
import { ObtenerRecordatorioUseCase } from "./application/useCases/ObtenerRecordatorioUseCase";
import { PausarRecordatorioUseCase } from "./application/useCases/PausarRecordatorioUseCase";
import { RestaurarRecordatorioUseCase } from "./application/useCases/RestaurarRecordatorioUseCase";
import { PapeleraRecordatorioController } from "./infrastructure/http/controllers/PapeleraRecordatorioController";
import { RecordatorioController } from "./infrastructure/http/controllers/RecordatorioController";
import { RecordatorioRouter } from "./infrastructure/http/routes/RecordatorioRouter";
import { PrismaRecordatorioRepository } from "./infrastructure/repository/PrismaRecordatorioRepository";

const repo = new PrismaRecordatorioRepository();

export const recordatorioModule: AppModule = {
	mount(app, container) {
		const accesoOrg = container.get(ORGANIZACION_TOKENS.AccesoOrganizacion);
		const acceso = new AccesoRecordatorio(repo, accesoOrg);
		const uow = container.get(TOKENS.UnitOfWork);
		const eventBus = container.get(TOKENS.EventBus);

		const controller = new RecordatorioController({
			crear: new CrearRecordatorioUseCase(
				repo,
				acceso,
				env.ZONA_HORARIA,
				eventBus,
			),
			obtenerTodos: new ObtenerRecordatoriosUseCase(repo, acceso),
			obtenerUno: new ObtenerRecordatorioUseCase(acceso),
			actualizar: new ActualizarRecordatorioUseCase(repo, acceso, eventBus),
			pausar: new PausarRecordatorioUseCase(repo, acceso, eventBus),
			activar: new ActivarRecordatorioUseCase(repo, acceso, eventBus),
			eliminar: new EliminarRecordatorioUseCase(repo, acceso, eventBus),
		});

		const papelera = new PapeleraRecordatorioController({
			obtenerTodos: new ObtenerPapeleraRecordatoriosUseCase(repo),
			restaurar: new RestaurarRecordatorioUseCase(repo, acceso, uow, eventBus),
			eliminar: new EliminarRecordatorioDefinitivoUseCase(
				repo,
				acceso,
				eventBus,
			),
		});

		const router = new RecordatorioRouter(
			container.get(AUTH_TOKENS.AuthMiddleware),
			container.get(TOKENS.PermisoGuard),
			controller,
			papelera,
		);

		app.route("/api/recordatorios", router.router);
	},
	onStart(container) {
		const scheduler = container.get(TOKENS.Scheduler);
		const despachar = new DespacharRecordatorios(
			repo,
			container.get(TOKENS.UnitOfWork),
			container.get(TOKENS.EventBus),
		);

		scheduler.programar("recordatorio.despachar", 60_000, async () => {
			await despachar.ejecutar();
		});

		scheduler.programar(
			"recordatorio.purgar-papelera",
			60 * 60 * 1000,
			async () => {
				await repo.purgarEliminados(
					new Date(
						Date.now() - DIAS_PAPELERA_RECORDATORIOS * 24 * 60 * 60 * 1000,
					),
				);
			},
		);

		return undefined;
	},
};
