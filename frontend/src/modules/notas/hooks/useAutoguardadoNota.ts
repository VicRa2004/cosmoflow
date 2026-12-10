import { useBlocker } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useAtajoGuardar } from "@/core/components/form/useAtajoGuardar";
import type { NotaDto } from "../api/notasApi";
import { useActualizarNotaMutation } from "../hooks/useNotasMutation";
import { type NotaFormValues, notaFormSchema } from "../schemas/notaSchemas";

/** Pausa al escribir tras la que se guarda sola una nota existente. */
const ESPERA_AUTOGUARDADO_MS = 1000;

export type EstadoGuardado =
	| "guardado"
	| "pendiente"
	| "guardando"
	| "error"
	| "invalido";

interface UseAutoguardadoNotaParams {
	inicial?: NotaDto;
	iniciales: NotaFormValues;
	valores: NotaFormValues;
	obtenerValoresActuales: () => NotaFormValues;
	estaEnviando: () => boolean;
	enviarCreacion: () => Promise<void>;
}

/**
 * Autoguardado con cola en edición (tras 1 s sin escribir, con Ctrl+S y al salir)
 * y confirmación de salida si quedan cambios sin guardar al crear.
 */
export function useAutoguardadoNota({
	inicial,
	iniciales,
	valores,
	obtenerValoresActuales,
	estaEnviando,
	enviarCreacion,
}: UseAutoguardadoNotaParams) {
	const actualizar = useActualizarNotaMutation();
	const guardada = useRef(false);
	// Edición: lo último que se guardó, para no repetir ni perder cambios.
	const ultimoGuardado = useRef(JSON.stringify(iniciales));
	const cola = useRef<Promise<void>>(Promise.resolve());
	const descartada = useRef(false);
	const [estado, setEstado] = useState<EstadoGuardado>("guardado");

	/** Guarda lo que haya ahora; en cola, para que dos guardados no se crucen. */
	const guardarAhora = (): Promise<void> => {
		cola.current = cola.current
			.catch(() => {})
			.then(async () => {
				if (!inicial || descartada.current) return;
				const actuales = obtenerValoresActuales();
				const clave = JSON.stringify(actuales);
				if (clave === ultimoGuardado.current) return;
				const datos = notaFormSchema.safeParse(actuales);
				if (!datos.success) {
					setEstado("invalido");
					throw new Error("Nota no válida");
				}
				setEstado("guardando");
				try {
					await actualizar.mutateAsync({ id: inicial.id, datos: datos.data });
				} catch (error) {
					setEstado("error");
					throw error;
				}
				ultimoGuardado.current = clave;
				setEstado(
					JSON.stringify(obtenerValoresActuales()) === clave
						? "guardado"
						: "pendiente",
				);
			});
		return cola.current;
	};

	const clave = JSON.stringify(valores);
	// biome-ignore lint/correctness/useExhaustiveDependencies: guardarAhora lee el formulario actual.
	useEffect(() => {
		if (!inicial || clave === ultimoGuardado.current) return;
		setEstado("pendiente");
		const espera = setTimeout(
			() => guardarAhora().catch(() => {}),
			ESPERA_AUTOGUARDADO_MS,
		);
		return () => clearTimeout(espera);
	}, [clave]);

	// Al crear, salir con cambios pide confirmación; al editar, se guarda antes de salir.
	const sinGuardar = () => {
		const claveActual = JSON.stringify(obtenerValoresActuales());
		return inicial
			? !descartada.current && claveActual !== ultimoGuardado.current
			: !guardada.current && claveActual !== JSON.stringify(iniciales);
	};

	const salida = useBlocker({
		shouldBlockFn: async () => {
			if (!inicial) return sinGuardar();
			try {
				await guardarAhora();
				return false;
			} catch {
				return true;
			}
		},
		enableBeforeUnload: sinGuardar,
		withResolver: true,
	});

	useAtajoGuardar(() => {
		if (inicial) guardarAhora().catch(() => {});
		else if (!estaEnviando()) enviarCreacion().catch(() => {});
	});

	return {
		estado,
		salida,
		guardarAhora,
		marcarGuardada: () => {
			guardada.current = true;
		},
		marcarDescartada: () => {
			descartada.current = true;
		},
	};
}
