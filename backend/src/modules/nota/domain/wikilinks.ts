// `[[Título]]`, `[[Título|alias]]` o `[[Título#sección]]`, como los escribe el editor
// (`frontend/src/modules/adjuntos/editor/wikilinks.ts`); también el `\[\[` antiguo.
const WIKILINK = /(?<!!)\\?\[\\?\[([^[\]|#^\\]+)[^[\]]*\]\]/g;

const normalizar = (titulo: string) => titulo.trim().toLocaleLowerCase();

/** `true` si `contenido` tiene un wikilink a la nota `titulo` (sin distinguir mayúsculas). */
export const enlazaA = (contenido: string, titulo: string): boolean => {
	const buscado = normalizar(titulo);
	for (const [, destino] of contenido.matchAll(WIKILINK)) {
		if (destino && normalizar(destino) === buscado) return true;
	}
	return false;
};
