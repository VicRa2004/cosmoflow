import type { QueryClient } from "@tanstack/react-query";
import type { NotaDto } from "../api/notasApi";
import { notasKeys } from "../hooks/useNotasQuery";

/** Recién cifrada una nota: quita de la caché las copias que quedaban en claro. */
export function olvidarTextoEnClaro(queryClient: QueryClient, nota: NotaDto) {
	for (const queryKey of [
		notasKeys.versiones(nota.id),
		notasKeys.lectura(nota.id),
		notasKeys.lists(),
	]) {
		queryClient.removeQueries({ queryKey });
	}
	// Las mutaciones guardan su cuerpo: las anteriores al cifrado llevaban el texto.
	queryClient.getMutationCache().clear();
}
