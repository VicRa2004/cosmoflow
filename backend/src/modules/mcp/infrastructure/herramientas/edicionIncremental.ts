import { z } from "zod";
import {
	destinoArchivo,
	destinoDe,
	type Registrador,
	resultado,
} from "./comun";

const MAX_CONTENIDO = 100_000;

export interface EntradaEdicionContenido {
	modo: "anexar" | "reemplazar";
	texto?: string;
	encabezado?: string;
	buscar?: string;
	reemplazarCon?: string;
	todas?: boolean;
}

/**
 * Transformación pura para `editar_contenido`: anexa texto o reemplaza un fragmento exacto
 * validando coincidencia única por defecto para evitar sobrescrituras ambiguas.
 */
export function aplicarEdicionContenido(
	actual: string,
	entrada: EntradaEdicionContenido,
): string {
	let nuevo: string;
	if (entrada.modo === "anexar") {
		if (!entrada.texto || entrada.texto.length === 0) {
			throw new Error("Indica `texto` no vacío para modo='anexar'");
		}
		const bloque = entrada.encabezado?.trim()
			? `${entrada.encabezado.trim()}\n\n${entrada.texto}`
			: entrada.texto;
		nuevo =
			actual.trim().length === 0
				? bloque
				: `${actual.replace(/\s+$/, "")}\n\n${bloque}`;
	} else {
		const { buscar, reemplazarCon, todas = false } = entrada;
		if (!buscar || buscar.length === 0) {
			throw new Error("Indica `buscar` no vacío para modo='reemplazar'");
		}
		if (reemplazarCon === undefined) {
			throw new Error("Indica `reemplazarCon` para modo='reemplazar'");
		}
		const partes = actual.split(buscar);
		const coincidencias = partes.length - 1;
		if (coincidencias === 0) {
			throw new Error(
				"No se encontró el fragmento indicado en `buscar` dentro del contenido actual",
			);
		}
		if (coincidencias > 1 && !todas) {
			throw new Error(
				`El fragmento indicado en \`buscar\` aparece ${coincidencias} veces; incluye más contexto para que sea único o pasa todas=true`,
			);
		}
		nuevo = partes.join(reemplazarCon);
	}

	if (nuevo.length > MAX_CONTENIDO) {
		throw new Error(
			`El contenido resultante supera el límite de ${MAX_CONTENIDO} caracteres`,
		);
	}
	return nuevo;
}

export function registrarEdicionIncremental(reg: Registrador): void {
	const { api } = reg;

	reg.tool(
		"editar_contenido",
		{
			description:
				"Edita incrementalmente el Markdown de una tarea o nota (tareaId o notaId) sin reenviar el documento entero. Soporta modo='anexar' (añade al final, opcionalmente con encabezado) y modo='reemplazar' (busca fragmento exacto y falla si no existe o es ambiguo, salvo todas=true).",
			inputSchema: {
				...destinoArchivo,
				modo: z.enum(["anexar", "reemplazar"]),
				texto: z
					.string()
					.optional()
					.describe(
						"Markdown a añadir al final (obligatorio en modo='anexar')",
					),
				encabezado: z
					.string()
					.max(200)
					.optional()
					.describe("Encabezado opcional antes de `texto`, p. ej. '## Avance'"),
				buscar: z
					.string()
					.optional()
					.describe(
						"Fragmento exacto a sustituir (obligatorio en modo='reemplazar')",
					),
				reemplazarCon: z
					.string()
					.optional()
					.describe(
						"Texto sustituto (obligatorio en modo='reemplazar'; puede ser '')",
					),
				todas: z
					.boolean()
					.optional()
					.describe(
						"Si true, reemplaza todas las apariciones; si false (defecto), exige coincidencia única",
					),
			},
		},
		{
			rutas: [
				["PUT", "/api/tareas/1"],
				["PUT", "/api/notas/1"],
			],
			requiereAlguno: true,
		},
		({
			tareaId,
			notaId,
			modo,
			texto,
			encabezado,
			buscar,
			reemplazarCon,
			todas,
		}) =>
			resultado(async () => {
				const d = destinoDe({ tareaId, notaId });
				const actual = (await api("GET", `/api/${d.recurso}/${d.id}`)) as {
					contenido?: string;
					isCifrada?: boolean;
					version?: number;
				};
				if (d.recurso === "notas" && actual.isCifrada) {
					throw new Error(
						"Nota cifrada con contraseña: su contenido solo se puede editar en la web.",
					);
				}
				const contenido = aplicarEdicionContenido(actual.contenido ?? "", {
					modo,
					texto,
					encabezado,
					buscar,
					reemplazarCon,
					todas,
				});
				return api("PUT", `/api/${d.recurso}/${d.id}`, {
					contenido,
					...(typeof actual.version === "number" && {
						versionEsperada: actual.version,
					}),
				});
			}),
	);
}
