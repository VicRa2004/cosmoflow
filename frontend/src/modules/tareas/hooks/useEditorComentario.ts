import {
	type KeyboardEvent,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	deserializarParaEditor,
	detectarConsultaMencion,
	type MencionableComentario,
	serializarMenciones,
} from "../utils/mencionesComentario";

export const MAX_CARACTERES_COMENTARIO = 10_000;

interface UseEditorComentarioParams {
	inicial?: string;
	autoFocus?: boolean;
	miembros: MencionableComentario[];
	onEnviar: (contenido: string) => Promise<unknown>;
	onCancelar?: () => void;
}

/**
 * Estado, autocompletado de menciones `@`, atajos de teclado y envío
 * para el editor clásico de comentarios.
 */
export function useEditorComentario({
	inicial = "",
	autoFocus = false,
	miembros,
	onEnviar,
	onCancelar,
}: UseEditorComentarioParams) {
	const estadoInicial = useMemo(
		() => deserializarParaEditor(inicial),
		[inicial],
	);
	const [texto, setTexto] = useState(estadoInicial.texto);
	const [menciones, setMenciones] = useState<Map<string, number>>(
		() => new Map(estadoInicial.menciones),
	);
	const [consultaMencion, setConsultaMencion] = useState<{
		inicio: number;
		consulta: string;
	} | null>(null);
	const [indiceActivo, setIndiceActivo] = useState(0);
	const [enviando, setEnviando] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const sugerencias = useMemo(() => {
		if (!consultaMencion || miembros.length === 0) return [];
		const q = consultaMencion.consulta.trim().toLowerCase();
		return miembros
			.filter(
				(m) =>
					q === "" ||
					m.nombre.toLowerCase().includes(q) ||
					(m.email?.toLowerCase().includes(q) ?? false),
			)
			.slice(0, 6);
	}, [consultaMencion, miembros]);

	const menuAbierto = consultaMencion !== null && sugerencias.length > 0;

	// Ajustar altura del textarea de forma fluida según el contenido.
	useEffect(() => {
		const el = textareaRef.current;
		if (!el) return;
		el.style.height = "auto";
		el.style.height = `${Math.min(el.scrollHeight, 224)}px`;
		void texto.length;
	}, [texto]);

	useEffect(() => {
		if (autoFocus) {
			const el = textareaRef.current;
			if (el) {
				el.focus();
				el.setSelectionRange(el.value.length, el.value.length);
			}
		}
	}, [autoFocus]);

	const actualizarMencionDesdeCursor = (valor: string, cursor: number) => {
		if (miembros.length === 0) {
			setConsultaMencion(null);
			return;
		}
		const detectada = detectarConsultaMencion(valor, cursor);
		setConsultaMencion(detectada);
		setIndiceActivo(0);
	};

	const insertarMencion = (miembro: MencionableComentario) => {
		const el = textareaRef.current;
		if (!consultaMencion) return;
		const cursor = el?.selectionStart ?? texto.length;
		const antes = texto.slice(0, consultaMencion.inicio);
		const despues = texto.slice(cursor);
		const insercion = `@${miembro.nombre} `;
		const nuevoTexto = `${antes}${insercion}${despues}`;
		const nuevoCursor = antes.length + insercion.length;

		setTexto(nuevoTexto);
		setMenciones((prev) => {
			const copia = new Map(prev);
			copia.set(miembro.nombre, miembro.id);
			return copia;
		});
		setConsultaMencion(null);
		setError(null);

		requestAnimationFrame(() => {
			if (!textareaRef.current) return;
			textareaRef.current.focus();
			textareaRef.current.setSelectionRange(nuevoCursor, nuevoCursor);
		});
	};

	const abrirSelectorMencion = () => {
		const el = textareaRef.current;
		if (!el) return;
		const pos = el.selectionStart ?? texto.length;
		const antes = texto.slice(0, pos);
		const despues = texto.slice(el.selectionEnd ?? pos);
		const necesitaEspacio = antes.length > 0 && !/[\s([{"'¿¡]$/.test(antes);
		const insercion = necesitaEspacio ? " @" : "@";
		const nuevoTexto = `${antes}${insercion}${despues}`;
		const nuevoCursor = antes.length + insercion.length;

		setTexto(nuevoTexto);
		setConsultaMencion({ inicio: nuevoCursor - 1, consulta: "" });
		setIndiceActivo(0);
		requestAnimationFrame(() => {
			el.focus();
			el.setSelectionRange(nuevoCursor, nuevoCursor);
		});
	};

	const enviar = async () => {
		const limpio = texto.trim();
		if (!limpio) {
			setError("Escribe algo antes de enviar");
			return;
		}
		const serializado = serializarMenciones(limpio, menciones, miembros);
		if (serializado.length > MAX_CARACTERES_COMENTARIO) {
			setError("Máximo 10.000 caracteres");
			return;
		}
		setError(null);
		setEnviando(true);
		try {
			await onEnviar(serializado);
			if (!onCancelar) {
				setTexto("");
				setMenciones(new Map());
				setConsultaMencion(null);
			}
		} finally {
			setEnviando(false);
		}
	};

	const manejarTecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (menuAbierto) {
			if (e.key === "ArrowDown") {
				e.preventDefault();
				setIndiceActivo((i) => (i + 1) % sugerencias.length);
				return;
			}
			if (e.key === "ArrowUp") {
				e.preventDefault();
				setIndiceActivo(
					(i) => (i - 1 + sugerencias.length) % sugerencias.length,
				);
				return;
			}
			if (e.key === "Enter" || e.key === "Tab") {
				e.preventDefault();
				const elegido = sugerencias[indiceActivo];
				if (elegido) insertarMencion(elegido);
				return;
			}
			if (e.key === "Escape") {
				e.preventDefault();
				setConsultaMencion(null);
				return;
			}
		}

		if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
			e.preventDefault();
			if (!enviando && texto.trim().length > 0) {
				void enviar();
			}
		} else if (e.key === "Escape" && onCancelar) {
			e.preventDefault();
			onCancelar();
		}
	};

	const cambiarTexto = (valor: string, cursor: number) => {
		setTexto(valor);
		if (error) setError(null);
		actualizarMencionDesdeCursor(valor, cursor);
	};

	const cerrarMenu = () => setConsultaMencion(null);

	return {
		texto,
		indiceActivo,
		enviando,
		error,
		textareaRef,
		sugerencias,
		menuAbierto,
		setIndiceActivo,
		actualizarMencionDesdeCursor,
		insertarMencion,
		abrirSelectorMencion,
		enviar,
		manejarTecla,
		cambiarTexto,
		cerrarMenu,
	};
}
