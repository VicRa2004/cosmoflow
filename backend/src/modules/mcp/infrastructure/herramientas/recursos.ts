import { ResourceTemplate } from "@modelcontextprotocol/server";
import type { Registrador } from "./comun";

/** Tareas y notas por URI, para clientes que adjuntan recursos a la conversación. */
export function registrarRecursos(reg: Registrador): void {
	const { servidor, api } = reg;

	for (const [que, recurso] of [
		["tarea", "tareas"],
		["nota", "notas"],
	] as const) {
		if (!reg.puede({ rutas: [["GET", `/api/${recurso}/1`]] })) continue;
		servidor.registerResource(
			que,
			new ResourceTemplate(`cosmoflow://${que}/{id}`, { list: undefined }),
			{
				title: que === "tarea" ? "Tarea" : "Nota",
				description: `Una ${que} de Cosmoflow por id, con su contenido completo.`,
				mimeType: "application/json",
			},
			async (uri, { id }) => ({
				contents: [
					{
						uri: uri.href,
						mimeType: "application/json",
						text: JSON.stringify(
							await api("GET", `/api/${recurso}/${Number(id)}`),
							null,
							2,
						),
					},
				],
			}),
		);
	}
}
