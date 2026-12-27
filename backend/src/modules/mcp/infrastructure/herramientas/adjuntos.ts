import { z } from "zod";
import { env } from "@/core/config/env";
import {
	adjuntosDe,
	destinoArchivo,
	destinoDe,
	enWeb,
	type Registrador,
	resultado,
} from "./comun";

export function registrarAdjuntos(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"subir_adjunto",
		{
			description:
				"Adjunta un archivo a una tarea o nota (tareaId o notaId). Tipos: texto (sql, txt, md, csv, tsv, json, log, xml, yaml), pdf, docx, xlsx, pptx, odt, ods, odp, doc, xls, ppt, zip, png, jpg, webp. Manda `texto` para archivos de texto o `contenidoBase64` para binarios; el contenido debe coincidir con la extensión del nombre. Solo para archivos pequeños (unos cientos de KB) cuyo contenido tengas: si es más grande o el usuario lo adjuntó en el chat (no recibes sus bytes), usa `enlace_para_adjuntar`.",
			inputSchema: {
				...destinoArchivo,
				nombre: z
					.string()
					.min(1)
					.max(255)
					.describe("Con extensión, p. ej. backup.sql"),
				texto: z
					.string()
					.optional()
					.describe("Contenido de un archivo de texto"),
				contenidoBase64: z
					.string()
					.optional()
					.describe("Contenido binario en base64"),
			},
		},
		{
			rutas: [
				["POST", "/api/tareas/1/archivos"],
				["POST", "/api/notas/1/archivos"],
			],
			requiereAlguno: true,
		},
		({ nombre, texto, contenidoBase64, ...destino }) =>
			resultado(async () => {
				if ((texto === undefined) === (contenidoBase64 === undefined)) {
					throw new Error("Manda `texto` o `contenidoBase64` (solo uno)");
				}
				const datos =
					texto !== undefined
						? new TextEncoder().encode(texto)
						: Uint8Array.from(Buffer.from(contenidoBase64 ?? "", "base64"));
				const form = new FormData();
				form.append("archivo", new File([datos], nombre));
				const d = destinoDe(destino);
				return enWeb(
					await api("POST", `/api/${d.recurso}/${d.id}/archivos`, form),
					d,
				);
			}),
	);

	reg.tool(
		"listar_adjuntos",
		{
			description:
				"Archivos adjuntos de una tarea o nota (tareaId o notaId): nombre, tipo, tamaño, autor, fecha y url de la tarea o nota en la web, desde donde se descargan.",
			inputSchema: destinoArchivo,
			annotations: { readOnlyHint: true },
		},
		{
			rutas: [
				["GET", "/api/tareas/1/archivos"],
				["GET", "/api/notas/1/archivos"],
			],
			requiereAlguno: true,
		},
		(destino) => resultado(() => adjuntosDe(api, destinoDe(destino))),
	);

	reg.tool(
		"enlace_para_adjuntar",
		{
			description:
				"Enlace a la tarea o nota (tareaId o notaId) en la web para que el usuario suba él mismo el archivo (arrastrar o elegir). Úsalo con archivos grandes o adjuntados en el chat, que no puedes mandar con `subir_adjunto`. Dale el enlace al usuario y, cuando diga que ya lo subió, compruébalo con `listar_adjuntos`.",
			inputSchema: destinoArchivo,
			annotations: { readOnlyHint: true },
		},
		{
			rutas: [
				["GET", "/api/tareas/1/archivos"],
				["GET", "/api/notas/1/archivos"],
			],
			requiereAlguno: true,
		},
		(destino) =>
			resultado(async () => {
				const d = destinoDe(destino);
				// Comprueba que existe y que el usuario la ve antes de darle el enlace.
				await api("GET", `/api/${d.recurso}/${d.id}/archivos`);
				return {
					url: `${env.APP_URL}/${d.recurso}/${d.id}`,
					maxMb: env.ADJUNTO_MAX_MB,
					instrucciones: `Abre el enlace con tu sesión iniciada y suelta el archivo en «Archivos adjuntos» (máximo ${env.ADJUNTO_MAX_MB} MB).`,
				};
			}),
	);
}
