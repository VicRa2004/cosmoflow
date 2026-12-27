import { z } from "zod";
import { env } from "@/core/config/env";
import { ESTADOS_RELEASE, PLATAFORMAS_ARTEFACTO } from "@/modules/release";
import { consulta, esObjeto, id, type Registrador, resultado } from "./comun";

const versionRelease = z
	.string()
	.trim()
	.min(1)
	.max(64)
	.regex(/^[A-Za-z0-9._+-]+$/)
	.describe("Versión SemVer o etiqueta, p. ej. 1.2.0 o v1.2.0-rc.1");

const rutaReleases = (organizacionId: number, proyectoId: number) =>
	`/api/organizaciones/${organizacionId}/proyectos/${proyectoId}/releases`;

const urlWebReleases = (organizacionId: number, proyectoId: number) =>
	`${env.APP_URL}/organizaciones/${organizacionId}/proyectos/${proyectoId}/releases`;

export function registrarReleases(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"listar_releases",
		{
			description:
				"Lista los releases y builds de un proyecto (los más recientes primero), filtrables por estado.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				estado: z.enum(ESTADOS_RELEASE).optional(),
			},
			annotations: { readOnlyHint: true },
		},
		{
			rutas: [["GET", "/api/organizaciones/1/proyectos/1/releases"]],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, estado }) =>
			resultado(() =>
				api(
					"GET",
					`${rutaReleases(organizacionId, proyectoId)}?${consulta({ estado })}`,
				),
			),
	);

	reg.tool(
		"obtener_release",
		{
			description:
				"Obtiene el detalle de un release de proyecto, incluyendo sus notas y artefactos subidos.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				id: id.describe("ID del release"),
			},
			annotations: { readOnlyHint: true },
		},
		{
			rutas: [["GET", "/api/organizaciones/1/proyectos/1/releases/1"]],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, id }) =>
			resultado(() =>
				api("GET", `${rutaReleases(organizacionId, proyectoId)}/${id}`),
			),
	);

	reg.tool(
		"crear_release",
		{
			description:
				"Crea un release para un proyecto (en estado borrador por defecto) con versión, título y notas en Markdown.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				version: versionRelease,
				titulo: z.string().max(150).optional(),
				notas: z
					.string()
					.max(20_000)
					.optional()
					.describe("Release notes en Markdown"),
				estado: z.enum(ESTADOS_RELEASE).optional(),
			},
		},
		{
			rutas: [["POST", "/api/organizaciones/1/proyectos/1/releases"]],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, ...datos }) =>
			resultado(() =>
				api("POST", rutaReleases(organizacionId, proyectoId), datos),
			),
	);

	reg.tool(
		"actualizar_release",
		{
			description:
				"Actualiza versión, título, notas o estado (borrador, publicado, archivado) de un release.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				id: id.describe("ID del release"),
				version: versionRelease.optional(),
				titulo: z.string().max(150).optional(),
				notas: z.string().max(20_000).optional(),
				estado: z.enum(ESTADOS_RELEASE).optional(),
			},
			annotations: { idempotentHint: true },
		},
		{
			rutas: [["PUT", "/api/organizaciones/1/proyectos/1/releases/1"]],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, id, ...cambios }) =>
			resultado(() =>
				api(
					"PUT",
					`${rutaReleases(organizacionId, proyectoId)}/${id}`,
					cambios,
				),
			),
	);

	reg.tool(
		"eliminar_release",
		{
			description: "Elimina un release y todos sus artefactos permanentemente.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				id: id.describe("ID del release"),
			},
			annotations: { destructiveHint: true },
		},
		{
			rutas: [["DELETE", "/api/organizaciones/1/proyectos/1/releases/1"]],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, id }) =>
			resultado(() =>
				api("DELETE", `${rutaReleases(organizacionId, proyectoId)}/${id}`),
			),
	);

	reg.tool(
		"subir_artefacto_release",
		{
			description:
				"Sube un artefacto pequeño/mediano a un release (fichas, texto, imágenes, zips pequeños). Manda `texto` o `contenidoBase64` (solo uno). Para binarios grandes (.apk, .aab, .exe, .AppImage, .dmg), usa `enlace_para_subir_artefacto` en su lugar.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				id: id.describe("ID del release"),
				nombre: z
					.string()
					.min(1)
					.max(255)
					.describe("Nombre con extensión, p. ej. checksums.txt o notas.pdf"),
				plataforma: z.enum(PLATAFORMAS_ARTEFACTO).optional(),
				texto: z.string().optional().describe("Contenido de archivo de texto"),
				contenidoBase64: z
					.string()
					.optional()
					.describe("Contenido binario en base64"),
			},
		},
		{
			rutas: [
				["POST", "/api/organizaciones/1/proyectos/1/releases/1/artefactos"],
			],
			soloInterno: true,
		},
		({
			organizacionId,
			proyectoId,
			id,
			nombre,
			plataforma,
			texto,
			contenidoBase64,
		}) =>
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
				if (plataforma) form.append("plataforma", plataforma);
				const artefacto = await api(
					"POST",
					`${rutaReleases(organizacionId, proyectoId)}/${id}/artefactos`,
					form,
				);
				return esObjeto(artefacto)
					? { ...artefacto, urlWeb: urlWebReleases(organizacionId, proyectoId) }
					: artefacto;
			}),
	);

	reg.tool(
		"enlace_para_subir_artefacto",
		{
			description:
				"Devuelve la URL web y el endpoint multipart (con ejemplo curl) para subir binarios grandes (.apk, .aab, .exe, .AppImage) a un release sin pasar sus bytes por JSON.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				id: id.describe("ID del release"),
				plataforma: z.enum(PLATAFORMAS_ARTEFACTO).optional(),
			},
			annotations: { readOnlyHint: true },
		},
		{
			rutas: [["GET", "/api/organizaciones/1/proyectos/1/releases/1"]],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, id, plataforma }) =>
			resultado(async () => {
				// Comprueba que el release existe y que el usuario tiene acceso antes de dar el enlace.
				await api("GET", `${rutaReleases(organizacionId, proyectoId)}/${id}`);
				const endpoint = `${env.APP_URL}${rutaReleases(organizacionId, proyectoId)}/${id}/artefactos${plataforma ? `?plataforma=${plataforma}` : ""}`;
				const url = urlWebReleases(organizacionId, proyectoId);
				return {
					url,
					endpointApi: endpoint,
					maxMb: env.RELEASE_ARTEFACTO_MAX_MB,
					ejemploCurl: `curl -X POST "${endpoint}" -H "Authorization: Bearer $COSMOFLOW_TOKEN" -F "archivo=@./mi-build.apk"`,
					instrucciones: `Sube el binario desde la web (${url}) o mediante multipart/form-data (campo «archivo», máximo ${env.RELEASE_ARTEFACTO_MAX_MB} MB) al endpointApi.`,
				};
			}),
	);

	reg.tool(
		"eliminar_artefacto_release",
		{
			description: "Elimina un artefacto subido a un release.",
			inputSchema: {
				organizacionId: id,
				proyectoId: id,
				id: id.describe("ID del release"),
				artefactoId: id.describe("ID del artefacto"),
			},
			annotations: { destructiveHint: true },
		},
		{
			rutas: [
				["DELETE", "/api/organizaciones/1/proyectos/1/releases/1/artefactos/1"],
			],
			soloInterno: true,
		},
		({ organizacionId, proyectoId, id, artefactoId }) =>
			resultado(() =>
				api(
					"DELETE",
					`${rutaReleases(organizacionId, proyectoId)}/${id}/artefactos/${artefactoId}`,
				),
			),
	);
}
