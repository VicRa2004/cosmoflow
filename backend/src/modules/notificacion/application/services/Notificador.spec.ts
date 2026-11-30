import { describe, expect, it, mock } from "bun:test";
import type { Preferencia } from "../../domain/catalogo";
import { Notificador } from "./Notificador";

const ANA = 1;
const BETO = 2;
const aviso = { asunto: "A", texto: "T", enlace: "/tareas/1" };

const preparar = ({
	guardadas = [] as Preferencia[],
	deOrganizacion = [] as Preferencia[],
	yaEnviado = false,
	falla = false,
} = {}) => {
	const repo = {
		destinatarios: mock(async (ids: number[]) =>
			ids.map((usuarioId) => ({
				usuarioId,
				email: `${usuarioId}@x.dev`,
				nombre: "X",
			})),
		),
		preferencias: mock(async () => guardadas),
		preferenciasOrganizacion: mock(async () => deOrganizacion),
		registrarEnvio: mock(async () => !yaEnviado),
		anularEnvio: mock(async () => {}),
	};
	const correo = {
		canal: "correo" as const,
		enviar: mock(async () => {
			if (falla) throw new Error("smtp caído");
		}),
	};
	return {
		repo,
		correo,
		notificador: new Notificador(repo as never, [correo]),
	};
};

const notificar = (notificador: Notificador) =>
	notificador.notificar({
		evento: "tareaAsignada",
		usuarioIds: [ANA, BETO, BETO],
		actorId: ANA,
		organizacionId: 10,
		clave: "tarea.responsablesAsignados:1:fecha",
		aviso,
	});

describe("Notificador", () => {
	it("avisa por correo por defecto, una vez, y nunca a quien hizo la acción", async () => {
		const { notificador, correo, repo } = preparar();
		await notificar(notificador);

		expect(repo.destinatarios).toHaveBeenCalledWith([BETO]);
		expect(correo.enviar).toHaveBeenCalledTimes(1);
		expect(repo.registrarEnvio).toHaveBeenCalledWith(
			"tarea.responsablesAsignados:1:fecha:2:correo",
		);
	});

	it("no avisa si el usuario lo desactivó", async () => {
		const { notificador, correo } = preparar({
			guardadas: [{ evento: "tareaAsignada", canal: "correo", activo: false }],
		});
		await notificar(notificador);
		expect(correo.enviar).not.toHaveBeenCalled();
	});

	it("sin elección del usuario vale la de la organización; la del usuario gana (RN-92)", async () => {
		const apagadoEnOrg: Preferencia[] = [
			{ evento: "tareaAsignada", canal: "correo", activo: false },
		];
		const soloOrg = preparar({ deOrganizacion: apagadoEnOrg });
		await notificar(soloOrg.notificador);
		expect(soloOrg.correo.enviar).not.toHaveBeenCalled();

		const ambos = preparar({
			deOrganizacion: apagadoEnOrg,
			guardadas: [{ evento: "tareaAsignada", canal: "correo", activo: true }],
		});
		await notificar(ambos.notificador);
		expect(ambos.correo.enviar).toHaveBeenCalledTimes(1);
	});

	it("no repite un aviso ya enviado en un intento anterior del outbox", async () => {
		const { notificador, correo } = preparar({ yaEnviado: true });
		await notificar(notificador);
		expect(correo.enviar).not.toHaveBeenCalled();
	});

	it("si el canal falla, anula el registro para que el reintento lo envíe", async () => {
		const { notificador, repo } = preparar({ falla: true });
		await expect(notificar(notificador)).rejects.toThrow("smtp caído");
		expect(repo.anularEnvio).toHaveBeenCalledWith(
			"tarea.responsablesAsignados:1:fecha:2:correo",
		);
	});

	it("propaga el notificacionId de app hacia movil por cada destinatario", async () => {
		const CLARA = 3;
		let secuencia = 100;
		const repo = {
			destinatarios: mock(async (ids: number[]) =>
				ids.map((usuarioId) => ({
					usuarioId,
					email: `${usuarioId}@x.dev`,
					nombre: "X",
					telegramChatId: null,
					pushTokens: [`tok-${usuarioId}`],
				})),
			),
			preferencias: mock(async () => [
				{
					evento: "tareaAsignada" as const,
					canal: "app" as const,
					activo: true,
				},
				{
					evento: "tareaAsignada" as const,
					canal: "movil" as const,
					activo: true,
				},
			]),
			preferenciasOrganizacion: mock(async () => []),
			registrarEnvio: mock(async () => true),
			anularEnvio: mock(async () => {}),
		};
		const app = {
			canal: "app" as const,
			enviar: mock(async () => ({ notificacionId: ++secuencia })),
		};
		const movil = {
			canal: "movil" as const,
			enviar: mock(async () => {}),
		};
		const notificador = new Notificador(repo as never, [app, movil]);

		await notificador.notificar({
			evento: "tareaAsignada",
			usuarioIds: [BETO, CLARA],
			actorId: ANA,
			organizacionId: 10,
			clave: "tarea.responsablesAsignados:1:fecha",
			aviso: { ...aviso, destino: { tipo: "tarea", id: 1 } },
		});

		expect(movil.enviar).toHaveBeenCalledTimes(2);
		expect(movil.enviar.mock.calls[0]?.[1]).toMatchObject({
			notificacionId: 101,
		});
		expect(movil.enviar.mock.calls[1]?.[1]).toMatchObject({
			notificacionId: 102,
		});
	});
});
