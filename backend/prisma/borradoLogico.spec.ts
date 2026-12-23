import { describe, expect, it } from "bun:test";

/**
 * RN-91: soft-delete en todas las entidades. Un modelo nuevo debe tener
 * `deletedAt` o estar aquí con el motivo; así no se cuela uno con borrado físico.
 */
const EXENTOS: Record<string, string> = {
	// Tablas de relación: se reemplazan enteras al editar la entidad dueña.
	UsuarioRol: "relación",
	RolPermiso: "relación",
	UsuarioPermiso: "relación",
	TareaTag: "relación",
	DependenciaTarea: "relación",
	NotaTag: "relación",
	// Salir o ser expulsado borra la fila; quién lo hizo queda en auditoría.
	MiembroOrganizacion: "relación",
	MiembroRolOrganizacion: "relación",
	MiembroEquipo: "relación",
	EquipoTag: "relación",
	ProyectoEquipo: "relación",
	IntegranteProyecto: "relación",
	TareaResponsable: "relación",
	RecordatorioDestinatario: "relación",
	TareaMencion: "relación",
	AccesoClienteProyecto: "relación",
	TicketTarea: "relación",
	// Soporte: un ticket se cierra, no se borra; su historial va con él (ADR 0009).
	Ticket: "no se borra: se cierra (`estado`)",
	TicketMensaje: "conversación del ticket: no se borra",
	TicketEvento: "historial del ticket, nunca se borra",
	// Técnicas: no son datos del usuario y caducan o se purgan solas.
	RefreshToken: "técnica",
	TokenCuenta: "técnica",
	TokenPersonal: "técnica: revocarlo lo invalida (`revocadoEn`)",
	EventoOutbox: "técnica",
	CodigoOAuth: "técnica: de un solo uso y caduca en minutos",
	DosPasos:
		"técnica: desactivar el 2FA borra el secreto (queda en auditoría); un secreto borrado no debe poder volver",
	CodigoRecuperacion: "técnica: de un solo uso; cae con su DosPasos",
	NotificacionEnviada: "técnica: claves de idempotencia que se purgan",
	Notificacion:
		"avisos de la campana en la app: se marcan leídas y se purgan por antigüedad",
	VinculoTelegram: "técnica: desvincular borra el vínculo",
	SuscripcionCalendario: "técnica: revocar o regenerar sustituye el token",
	PlantillaTarea:
		"molde sin historial: borrarla no afecta a las tareas creadas con ella",
	DispositivoPush: "técnica: tokens FCM que se dan de baja o caducan",
	PreferenciaNotificacion: "ajuste del usuario; se sobrescribe, no se borra",
	PreferenciaInterfaz: "ajuste del usuario; se sobrescribe, no se borra",
	PreferenciaNotificacionOrganizacion:
		"ajuste de la organización; se sobrescribe, no se borra",
	Auditoria: "registro histórico, nunca se borra",
	NotaVersion:
		"historial de su nota: cae con ella y se recorta por tope (las más antiguas)",
	Adjunto:
		"sin endpoint de borrado; la limpieza de huérfanos borra los que nada enlaza",
	ComentarioTarea:
		"se borra del todo a propósito: sin papelera, cae con su tarea",
	Subtarea:
		"checklist de la tarea: se reemplaza al editar y cae en cascada con ella",
	Invitacion: "cancelarla cambia su estado; nunca se borra",
	// Catálogo global de la plantilla; los roles por organización (RolOrganizacion) sí lo llevan.
	Rol: "catálogo global de la plantilla",
	Permiso: "catálogo global de la plantilla",
	ClaveIdempotencia: "técnica: respuestas guardadas una semana que se purgan",
	Release:
		"usa estado 'archivado' para conservar versiones; borrar es definitivo para liberar espacio de artefactos y permitir recrear la versión",
	ArtefactoRelease:
		"binarios pesados en almacenamiento; borrar es definitivo para liberar espacio y cae en cascada con su Release",
};

const schema = await Bun.file(`${import.meta.dir}/schema.prisma`).text();
const modelos = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map(
	([, nombre, cuerpo]) => ({ nombre, cuerpo }),
);

describe("Borrado lógico (RN-91)", () => {
	it("todo modelo tiene deletedAt o una exención justificada", () => {
		const sinBorradoLogico = modelos
			.filter(
				({ nombre, cuerpo }) =>
					!/^\s*deletedAt\s/m.test(cuerpo) && !EXENTOS[nombre],
			)
			.map(({ nombre }) => nombre);

		expect(modelos.length).toBeGreaterThan(10);
		expect(sinBorradoLogico).toEqual([]);
	});

	it("las exenciones siguen existiendo en el schema", () => {
		const nombres = modelos.map((m) => m.nombre);
		expect(Object.keys(EXENTOS).filter((n) => !nombres.includes(n))).toEqual(
			[],
		);
	});
});
