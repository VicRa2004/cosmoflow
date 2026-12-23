/**
 * Vistas de MCP Apps (extensión `io.modelcontextprotocol/ui`, spec 2026-01-26): HTML
 * autocontenido que el cliente pinta en un iframe aislado y que habla con él por
 * `postMessage` (JSON-RPC). Sin dependencias ni red: todo dato llega por el host y se
 * pinta con `textContent`, nunca como HTML.
 */
export const MIME_VISTA = "text/html;profile=mcp-app";

export const VISTAS = ["pendientes", "tarea", "nota"] as const;
export type Vista = (typeof VISTAS)[number];

export const uriVista = (vista: Vista) => `ui://cosmoflow/${vista}`;

/** Paleta «Noche índigo» de `frontend/src/index.css`; `light-dark` sigue al tema del host. */
const ESTILOS = `
:root {
	color-scheme: light dark;
	--superficie: light-dark(#ffffff, oklch(20.5% 0.018 272));
	--elevada: light-dark(oklch(96.4% 0.007 270), oklch(25% 0.02 272));
	--borde: light-dark(oklch(92.4% 0.009 270), oklch(27.5% 0.02 272));
	--borde-fuerte: light-dark(oklch(86.5% 0.012 270), oklch(34% 0.022 272));
	--tinta: light-dark(oklch(22% 0.025 270), oklch(96.5% 0.006 272));
	--tinta-suave: light-dark(oklch(38% 0.025 270), oklch(85% 0.014 272));
	--tinta-tenue: light-dark(oklch(53% 0.025 270), oklch(70% 0.02 272));
	--indigo: light-dark(oklch(45.7% 0.24 277), oklch(67.3% 0.182 277));
	--indigo-solido: oklch(53% 0.22 277);
	--indigo-fondo: light-dark(oklch(96.2% 0.018 272), oklch(25.7% 0.09 281 / 0.6));
	--rose: light-dark(oklch(51.4% 0.222 17), oklch(71.2% 0.194 13));
	--amber: light-dark(oklch(47.3% 0.137 46), oklch(82.8% 0.189 84));
	--emerald: light-dark(oklch(50.8% 0.118 166), oklch(76.5% 0.177 163));
	--seguro-arriba: 0px; --seguro-derecha: 0px; --seguro-abajo: 0px; --seguro-izquierda: 0px;
	overflow: auto;
	background: var(--superficie);
}
* { box-sizing: border-box; }
body {
	margin: 0; color: var(--tinta);
	padding: calc(12px + var(--seguro-arriba)) calc(14px + var(--seguro-derecha)) calc(12px + var(--seguro-abajo)) calc(14px + var(--seguro-izquierda));
	font: 14px/1.5 var(--font-sans, "Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif);
	accent-color: var(--indigo-solido);
}
h1 { font-size: 16px; font-weight: 600; margin: 0; overflow-wrap: anywhere; }
h2 { font-size: 12px; font-weight: 600; margin: 16px 0 6px; color: var(--tinta-tenue); text-transform: uppercase; letter-spacing: .04em; display: flex; justify-content: space-between; }
p { margin: 0; }
.tenue { color: var(--tinta-tenue); }
.error { color: var(--rose); margin-top: 8px; }
.barra { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
.barra .acciones { display: flex; gap: 6px; flex-wrap: wrap; margin-left: auto; }
.chips { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
.chip { display: inline-flex; align-items: center; gap: 4px; background: var(--elevada); color: var(--tinta-suave); border-radius: 6px; padding: 1px 7px; font-size: 12px; white-space: nowrap; }
.chip.alta, .chip.vencida { color: var(--rose); }
.chip.media, .chip.hoy { color: var(--amber); }
.chip.progreso { color: var(--indigo); background: var(--indigo-fondo); }
.punto { width: 8px; height: 8px; border-radius: 50%; flex: none; }
button, select { font: inherit; color: inherit; background: var(--superficie); border: 1px solid var(--borde-fuerte); border-radius: 6px; padding: 3px 10px; cursor: pointer; }
button:hover:not(:disabled) { background: var(--elevada); }
button:disabled, select:disabled { opacity: .5; cursor: not-allowed; }
button.primario { background: var(--indigo-solido); border-color: transparent; color: #fff; }
button.primario:hover:not(:disabled) { background: oklch(47% 0.21 277); }
button.fantasma { border-color: transparent; background: transparent; color: var(--tinta-suave); }
ul { list-style: none; margin: 0; padding: 0; }
.lista > li { display: flex; gap: 10px; align-items: flex-start; padding: 9px 0; border-top: 1px solid var(--borde); }
.lista > li:first-child { border-top: 0; }
.lista .cuerpo { flex: 1; min-width: 0; }
.lista .titulo { all: unset; cursor: pointer; font-weight: 500; overflow-wrap: anywhere; }
.lista .titulo:hover { color: var(--indigo); }
.lista .titulo:focus-visible { outline: 2px solid var(--indigo-solido); outline-offset: 2px; border-radius: 2px; }
.lista .chips { margin-top: 3px; }
.completar { width: 18px; height: 18px; margin-top: 2px; flex: none; cursor: pointer; }
.paginas { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--borde); }
.franja { border-left: 3px solid var(--color, transparent); padding-left: 10px; }
dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 14px; margin: 12px 0 0; font-size: 13px; }
dt { color: var(--tinta-tenue); }
dd { margin: 0; overflow-wrap: anywhere; }
.texto { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--tinta-suave); background: var(--elevada); border-radius: 8px; padding: 8px 10px; max-height: 260px; overflow: auto; }
.progreso-barra { height: 4px; border-radius: 2px; background: var(--elevada); overflow: hidden; margin-bottom: 4px; }
.progreso-barra > span { display: block; height: 100%; background: var(--emerald); }
.checklist label { display: flex; gap: 8px; align-items: flex-start; padding: 3px 0; cursor: pointer; }
.checklist .hecha { text-decoration: line-through; color: var(--tinta-tenue); }
:focus-visible { outline: 2px solid var(--indigo-solido); outline-offset: 2px; }
`;

/** Puente con el host y las tres vistas; `VISTA` decide cuál pinta el primer resultado. */
const SCRIPT = `
const ESTADOS = [["pendiente", "Pendiente"], ["en_progreso", "En progreso"], ["en_revision", "En revisión"], ["completada", "Completada"], ["cancelada", "Cancelada"]];
const PRIORIDAD = { alta: "Alta", media: "Media", baja: "Baja" };
const RECURRENCIA = { diaria: "Cada día", semanal: "Cada semana", mensual: "Cada mes" };
const app = document.getElementById("app");
const pendientes = new Map();
let siguienteId = 0;
let contexto = {};
let capacidades = {};
let pagina = null; // última página de pendientes: con ella aparece «← Pendientes»
let detalles = null; // los de la tarea abierta: las acciones devuelven la tarea sin ellos
let repintar = () => {};

const enviar = (method, params) => new Promise((ok, mal) => {
	const id = ++siguienteId;
	pendientes.set(id, { ok, mal });
	parent.postMessage({ jsonrpc: "2.0", id, method, params }, "*");
});
const avisar = (method, params) => parent.postMessage({ jsonrpc: "2.0", method, params }, "*");

const datosDe = (resultado) => {
	if (resultado?.structuredContent !== undefined) return resultado.structuredContent;
	try { return JSON.parse(resultado?.content?.[0]?.text ?? "null"); } catch { return null; }
};

async function llamar(name, args) {
	const resultado = await enviar("tools/call", { name, arguments: args });
	if (resultado?.isError) throw new Error(resultado.content?.[0]?.text ?? "Error");
	return datosDe(resultado);
}

function el(tag, props = {}, ...hijos) {
	const nodo = document.createElement(tag);
	for (const [clave, valor] of Object.entries(props)) {
		if (clave.startsWith("aria-") || clave === "role") nodo.setAttribute(clave, valor);
		else nodo[clave] = valor;
	}
	nodo.append(...hijos.filter((h) => h !== null && h !== undefined && h !== false));
	return nodo;
}
const boton = (texto, alPulsar, props = {}) => el("button", { type: "button", textContent: texto, onclick: alPulsar, ...props });
const chip = (texto, clase = "") => el("span", { className: "chip " + clase, textContent: texto });

const formato = (opciones) => {
	try { return new Intl.DateTimeFormat(contexto.locale || "es", opciones); }
	catch { return new Intl.DateTimeFormat("es", { ...opciones, timeZone: opciones.timeZone && "UTC" }); }
};
// Las fechas de tarea son días sin hora: se leen en UTC para no correrse un día.
const dia = (iso) => iso ? formato({ day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z")) : null;
const momento = (iso) => iso ? formato({ dateStyle: "medium", timeStyle: "short", timeZone: contexto.timeZone }).format(new Date(iso)) : null;
const hoy = () => formato({ year: "numeric", month: "2-digit", day: "2-digit", timeZone: contexto.timeZone }).formatToParts(new Date())
	.reduce((a, p) => ({ ...a, [p.type]: p.value }), {});

function chipVence(iso, estado) {
	if (!iso) return null;
	const { year, month, day } = hoy();
	const dias = Math.round((Date.parse(iso + "T00:00:00Z") - Date.parse(year + "-" + month + "-" + day + "T00:00:00Z")) / 864e5);
	const abierta = estado === "pendiente" || estado === "en_progreso" || estado === "en_revision";
	if (abierta && dias < 0) return chip("Vencida · " + dia(iso), "vencida");
	if (abierta && dias === 0) return chip("Vence hoy", "hoy");
	if (abierta && dias === 1) return chip("Vence mañana", "hoy");
	return chip("Vence " + dia(iso));
}

let aviso = null;
function mostrarError(error) {
	aviso?.remove();
	aviso = el("p", { className: "error", role: "alert", textContent: error instanceof Error ? error.message : String(error) });
	app.append(aviso);
}
async function intentar(trabajo) {
	try { await trabajo(); } catch (error) { mostrarError(error); }
}
const cargando = (texto = "Cargando…") => app.replaceChildren(el("p", { className: "tenue", textContent: texto }));

/** Lo que el usuario mira, para que el asistente lo sepa sin preguntar. */
function contarAlModelo(texto) {
	if (capacidades.updateModelContext) enviar("ui/update-model-context", { content: [{ type: "text", text: texto }] }).catch(() => {});
}

function botonPantalla() {
	if (!contexto.availableDisplayModes?.includes("fullscreen")) return null;
	const completa = contexto.displayMode === "fullscreen";
	return boton(completa ? "Reducir" : "Ampliar", () => intentar(async () => {
		const { mode } = await enviar("ui/request-display-mode", { mode: completa ? "inline" : "fullscreen" });
		contexto.displayMode = mode;
		repintar();
	}), { className: "fantasma", title: completa ? "Salir de pantalla completa" : "Pantalla completa" });
}
const botonAbrir = (url) => url && capacidades.openLinks
	? boton("Abrir en Cosmoflow", () => intentar(() => enviar("ui/open-link", { url })), { className: "primario" })
	: null;
const botonAyuda = (texto) => capacidades.message
	? boton("Pedir ayuda", () => intentar(() => enviar("ui/message", { role: "user", content: [{ type: "text", text: texto }] })))
	: null;
const botonVolver = () => pagina ? boton("← Pendientes", () => { pintarPendientes(pagina); contarAlModelo("El usuario volvió a su lista de pendientes."); }, { className: "fantasma" }) : null;

function pintarPendientes(datos) {
	pagina = datos;
	repintar = () => pintarPendientes(pagina);
	const { datos: tareas = [], pagina: actual = 1, totalPaginas = 1, totalElementos = tareas.length } = datos;
	const irA = (n) => intentar(async () => { cargando(); pintarPendientes(await llamar("mostrar_pendientes", { pagina: n })); });
	const lista = el("ul", { className: "lista", "aria-label": "Tareas pendientes" });
	for (const tarea of tareas) {
		const completar = el("input", { type: "checkbox", className: "completar", disabled: tarea.bloqueada, "aria-label": "Completar «" + tarea.titulo + "»" });
		completar.onchange = () => intentar(async () => {
			completar.disabled = true;
			await llamar("completar_tarea", { id: tarea.id });
			const ultima = tareas.length === 1 && actual > 1;
			pintarPendientes(await llamar("mostrar_pendientes", { pagina: ultima ? actual - 1 : actual }));
		});
		const hechas = tarea.subtareas.filter((s) => s.completada).length;
		lista.append(el("li", {},
			completar,
			el("div", { className: "cuerpo" },
				boton(tarea.titulo, () => abrirTarea(tarea.id), { className: "titulo" }),
				el("div", { className: "chips" },
					tarea.color && el("span", { className: "punto", style: "background:" + tarea.color, "aria-hidden": "true" }),
					tarea.estado === "en_progreso" && chip("En progreso", "progreso"),
					tarea.estado === "en_revision" && chip("En revisión", "progreso"),
					chip("Prioridad " + PRIORIDAD[tarea.prioridad].toLowerCase(), tarea.prioridad),
					chipVence(tarea.fechaVencimiento, tarea.estado),
					tarea.subtareas.length > 0 && chip("☑ " + hechas + "/" + tarea.subtareas.length),
					tarea.bloqueada && chip(bloqueadaPor(tarea)),
				),
			),
			boton("Ver", () => abrirTarea(tarea.id), { "aria-label": "Ver «" + tarea.titulo + "»" }),
		));
	}
	app.replaceChildren(
		el("div", { className: "barra" },
			el("div", {}, el("h1", { textContent: "Pendientes" }), el("p", { className: "tenue", textContent: totalElementos === 1 ? "1 tarea" : totalElementos + " tareas" })),
			el("div", { className: "acciones" }, botonPantalla()),
		),
		tareas.length > 0 ? lista : el("p", { className: "tenue", textContent: "Nada pendiente. Buen trabajo." }),
		totalPaginas > 1 && el("nav", { className: "paginas", "aria-label": "Páginas" },
			boton("Anterior", () => irA(actual - 1), { disabled: actual <= 1 }),
			el("span", { className: "tenue", textContent: "Página " + actual + " de " + totalPaginas }),
			boton("Siguiente", () => irA(actual + 1), { disabled: actual >= totalPaginas }),
		),
	);
}

function abrirTarea(id) {
	intentar(async () => {
		cargando();
		const tarea = await llamar("mostrar_tarea", { id });
		pintarTarea(tarea);
		contarAlModelo("El usuario está viendo la tarea #" + tarea.id + " «" + tarea.titulo + "» de Cosmoflow.");
	});
}

function filasDetalle(filas) {
	const dl = el("dl");
	for (const [termino, valor] of filas) if (valor) dl.append(el("dt", { textContent: termino }), el("dd", { textContent: valor }));
	return dl;
}

function bloqueadaPor(tarea) {
	const faltan = (tarea.dependencias ?? []).filter((d) => d.estado !== "completada" && d.estado !== "cancelada").length;
	return faltan === 1 ? "Bloqueada por 1 tarea" : "Bloqueada por " + faltan + " tareas";
}

function pintarTarea(tarea) {
	if (tarea.detalles) detalles = tarea.detalles;
	repintar = () => pintarTarea(tarea);
	const d = detalles ?? {};
	const hechas = tarea.subtareas.filter((s) => s.completada).length;
	const actualizar = (cambios) => intentar(async () => pintarTarea(await llamar("actualizar_tarea", { id: tarea.id, ...cambios })));
	const estado = el("select", { "aria-label": "Estado", disabled: tarea.bloqueada });
	for (const [valor, texto] of ESTADOS) estado.append(el("option", { value: valor, textContent: texto, selected: tarea.estado === valor }));
	estado.onchange = () => actualizar({ estado: estado.value });

	const checklist = el("ul", { className: "checklist", "aria-label": "Subtareas" });
	for (const sub of tarea.subtareas) {
		const casilla = el("input", { type: "checkbox", checked: sub.completada });
		casilla.onchange = () => intentar(async () => {
			pintarTarea(await llamar("marcar_subtarea", { id: tarea.id, subtareaId: sub.id, completada: casilla.checked }));
		});
		checklist.append(el("li", {}, el("label", {}, casilla, el("span", { className: sub.completada ? "hecha" : "", textContent: sub.titulo }))));
	}
	const responsables = d.responsables?.length
		? d.responsables.map((r) => r.nombre + (r.asignadoPor ? " (asignada por " + r.asignadoPor + ")" : "")).join(", ")
		: tarea.organizacionId ? "Sin responsable" : "Tú (personal)";

	app.replaceChildren(
		el("div", { className: "barra" }, botonVolver(), el("div", { className: "acciones" },
			botonAyuda("Ayúdame a avanzar con la tarea #" + tarea.id + " «" + tarea.titulo + "» de Cosmoflow."),
			botonAbrir(d.url), botonPantalla(),
		)),
		el("div", tarea.color ? { className: "franja", style: "--color:" + tarea.color } : {},
			el("h1", { textContent: tarea.titulo }),
			el("div", { className: "chips" },
				estado,
				chip("Prioridad " + PRIORIDAD[tarea.prioridad].toLowerCase(), tarea.prioridad),
				chipVence(tarea.fechaVencimiento, tarea.estado),
				tarea.recurrencia && chip("↻ " + RECURRENCIA[tarea.recurrencia]),
				tarea.bloqueada && chip(bloqueadaPor(tarea), "vencida"),
			),
		),
		filasDetalle([
			["Dónde", d.lugar?.join(" › ")],
			["Responsables", responsables],
			["Empieza", dia(tarea.fechaInicio)],
			["Vence", dia(tarea.fechaVencimiento)],
			["Tags", d.tags?.join(", ")],
			["Depende de", tarea.dependencias?.map((t) => t.titulo + " (" + (ESTADOS.find(([v]) => v === t.estado)?.[1] ?? t.estado).toLowerCase() + ")").join(", ")],
		]),
		el("h2", {}, el("span", { textContent: "Descripción" })),
		tarea.contenido?.trim() ? el("div", { className: "texto", textContent: tarea.contenido }) : el("p", { className: "tenue", textContent: "Sin descripción." }),
		tarea.subtareas.length > 0 && el("section", {},
			el("h2", {}, el("span", { textContent: "Subtareas" }), el("span", { textContent: hechas + "/" + tarea.subtareas.length })),
			el("div", { className: "progreso-barra", "aria-hidden": "true" }, el("span", { style: "width:" + (100 * hechas / tarea.subtareas.length) + "%" })),
			checklist,
		),
	);
}

function pintarNota(nota) {
	repintar = () => pintarNota(nota);
	const d = nota.detalles ?? {};
	app.replaceChildren(
		el("div", { className: "barra" }, el("div", { className: "acciones" },
			botonAyuda("Ayúdame con la nota #" + nota.id + " «" + nota.titulo + "» de Cosmoflow."),
			botonAbrir(d.url), botonPantalla(),
		)),
		el("div", nota.color ? { className: "franja", style: "--color:" + nota.color } : {},
			el("h1", { textContent: nota.titulo }),
			el("div", { className: "chips" }, nota.isFijada && chip("Fijada", "progreso"), ...(d.tags ?? []).map((t) => chip("#" + t))),
		),
		filasDetalle([
			["Dónde", d.lugar?.join(" › ")],
			["Creada", momento(nota.createdAt)],
			["Editada", momento(nota.updatedAt)],
		]),
		el("h2", {}, el("span", { textContent: "Contenido" })),
		nota.contenido?.trim() ? el("div", { className: "texto", textContent: nota.contenido }) : el("p", { className: "tenue", textContent: nota.isCifrada ? "Nota cifrada: ábrela en la web." : "Nota vacía." }),
	);
}

function mostrar(resultado) {
	if (resultado?.isError) return mostrarError(resultado.content?.[0]?.text ?? "Error");
	const datos = datosDe(resultado);
	if (!datos) return mostrarError("Respuesta sin datos");
	if (VISTA === "pendientes") return pintarPendientes(datos);
	if (VISTA === "tarea") return pintarTarea(datos);
	pintarNota(datos);
}

/** Tamaño según la spec: alto fijo → 100vh; máximo → max-height con scroll interno; el ancho lo pone el host. */
function aplicarDimensiones(dimensiones = {}) {
	const raiz = document.documentElement.style;
	raiz.height = dimensiones.height ? "100vh" : "";
	raiz.maxHeight = dimensiones.maxHeight ? dimensiones.maxHeight + "px" : "";
}

function aplicarContexto(cambios = {}) {
	contexto = { ...contexto, ...cambios };
	const raiz = document.documentElement;
	if (cambios.theme) raiz.style.colorScheme = cambios.theme;
	// Los colores son los de Cosmoflow; del host solo se toman las fuentes.
	for (const [clave, valor] of Object.entries(cambios.styles?.variables ?? {})) {
		if (valor && clave.startsWith("--font-")) raiz.style.setProperty(clave, valor);
	}
	if (cambios.styles?.css?.fonts) document.getElementById("fuentes").textContent = cambios.styles.css.fonts;
	if (cambios.containerDimensions) aplicarDimensiones(cambios.containerDimensions);
	const seguro = cambios.safeAreaInsets;
	if (seguro) for (const lado of [["top", "arriba"], ["right", "derecha"], ["bottom", "abajo"], ["left", "izquierda"]]) {
		raiz.style.setProperty("--seguro-" + lado[1], (seguro[lado[0]] ?? 0) + "px");
	}
	if (cambios.locale || cambios.timeZone || cambios.displayMode || cambios.availableDisplayModes) repintar();
}

addEventListener("message", (evento) => {
	if (evento.source !== parent) return;
	const mensaje = evento.data;
	if (!mensaje || mensaje.jsonrpc !== "2.0") return;
	if (mensaje.method === undefined) {
		const pendiente = pendientes.get(mensaje.id);
		if (!pendiente) return;
		pendientes.delete(mensaje.id);
		if (mensaje.error) pendiente.mal(new Error(mensaje.error.message));
		else pendiente.ok(mensaje.result);
	} else if (mensaje.method === "ui/notifications/tool-result") mostrar(mensaje.params);
	else if (mensaje.method === "ui/notifications/tool-input") cargando();
	else if (mensaje.method === "ui/notifications/tool-cancelled") cargando("Se canceló la consulta" + (mensaje.params?.reason ? ": " + mensaje.params.reason : "."));
	else if (mensaje.method === "ui/notifications/host-context-changed") aplicarContexto(mensaje.params);
	else if (mensaje.id !== undefined) parent.postMessage({ jsonrpc: "2.0", id: mensaje.id, result: {} }, "*"); // ping, ui/resource-teardown
});

let altoAvisado = 0;
new ResizeObserver(() => {
	const alto = Math.ceil(document.documentElement.getBoundingClientRect().height);
	if (alto === altoAvisado) return;
	altoAvisado = alto;
	avisar("ui/notifications/size-changed", { height: alto });
}).observe(document.body);

enviar("ui/initialize", {
	protocolVersion: "2026-01-26",
	appInfo: { name: "cosmoflow", version: "1.0.0" },
	appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
}).then((respuesta) => {
	capacidades = respuesta?.hostCapabilities ?? {};
	aplicarContexto(respuesta?.hostContext);
	avisar("ui/notifications/initialized", {});
}, mostrarError);
`;

export function vistaHtml(vista: Vista): string {
	return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Cosmoflow</title>
<style>${ESTILOS}</style>
<style id="fuentes"></style>
</head>
<body>
<main id="app" aria-live="polite"><p class="tenue">Cargando…</p></main>
<script>const VISTA = ${JSON.stringify(vista)};${SCRIPT}</script>
</body>
</html>`;
}
