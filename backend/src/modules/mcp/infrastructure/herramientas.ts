import type { McpServer } from "@modelcontextprotocol/server";
import { registrarAdjuntos } from "./herramientas/adjuntos";
import { registrarComentariosYActividad } from "./herramientas/comentariosActividad";
import {
	type Api,
	type ContextoRegistroMcp,
	crearRegistrador,
} from "./herramientas/comun";
import { registrarContexto } from "./herramientas/contexto";
import { registrarEdicionIncremental } from "./herramientas/edicionIncremental";
import { registrarNotas } from "./herramientas/notas";
import { registrarNotificacionesYBusqueda } from "./herramientas/notificaciones";
import { registrarOrganizaciones } from "./herramientas/organizaciones";
import { registrarPrompts } from "./herramientas/prompts";
import { registrarRecordatorios } from "./herramientas/recordatorios";
import { registrarRecursos } from "./herramientas/recursos";
import { registrarReleases } from "./herramientas/releases";
import { registrarTareas } from "./herramientas/tareas";
import { registrarAccionesTareas } from "./herramientas/tareasAcciones";
import { registrarTickets } from "./herramientas/tickets";
import { registrarVistas } from "./herramientas/vistas";

export type { Api, ContextoRegistroMcp };

const CONTEXTO_COMPLETO: ContextoRegistroMcp = {
	alcances: null,
	soloCliente: false,
};

/**
 * Registra en `servidor` solo las herramientas permitidas por los alcances del token y
 * el tipo de membresía (oculta herramientas internas a clientes de soporte, ADR 0009).
 * Todo pasa por la API REST con el token del usuario: mismos permisos y validaciones, nunca más.
 */
export function registrarHerramientas(
	servidor: McpServer,
	api: Api,
	contexto: ContextoRegistroMcp = CONTEXTO_COMPLETO,
): void {
	const reg = crearRegistrador(servidor, api, contexto);
	registrarTareas(reg);
	registrarAccionesTareas(reg);
	registrarComentariosYActividad(reg);
	registrarNotas(reg);
	registrarEdicionIncremental(reg);
	registrarContexto(reg);
	registrarOrganizaciones(reg);
	registrarTickets(reg);
	registrarReleases(reg);
	registrarRecordatorios(reg);
	registrarNotificacionesYBusqueda(reg);
	registrarAdjuntos(reg);
	registrarPrompts(reg);
	registrarRecursos(reg);
	registrarVistas(reg);
}
