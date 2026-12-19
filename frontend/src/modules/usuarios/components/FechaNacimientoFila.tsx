import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/core/components/ui/Button";
import { Input } from "@/core/components/ui/Input";
import {
	ANIO_MINIMO_NACIMIENTO,
	fechaLocalIso,
	formatearFechaCivil,
	parsearFechaCivil,
} from "@/core/cumpleanos";
import {
	useActualizarPerfilMutation,
	usePerfilQuery,
} from "../hooks/usePerfilQuery";

function crearSchemaFechaNacimiento() {
	const hoy = fechaLocalIso(new Date());
	return z
		.string()
		.trim()
		.refine(
			(valor) => valor === "" || parsearFechaCivil(valor) !== null,
			"Introduce una fecha válida",
		)
		.refine((valor) => {
			if (valor === "") return true;
			const partes = parsearFechaCivil(valor);
			return partes !== null && partes.anio >= ANIO_MINIMO_NACIMIENTO;
		}, `No puede ser anterior a ${ANIO_MINIMO_NACIMIENTO}`)
		.refine(
			(valor) => valor === "" || valor <= hoy,
			"La fecha de nacimiento no puede ser futura",
		);
}

export function FechaNacimientoFila() {
	const { data, isPending, isError } = usePerfilQuery();
	const actualizar = useActualizarPerfilMutation();
	const [editando, setEditando] = useState(false);
	const [valor, setValor] = useState("");
	const [error, setError] = useState<string | undefined>();

	const fechaActual = data?.fechaNacimiento ?? null;

	const abrirEdicion = () => {
		setValor(fechaActual ?? "");
		setError(undefined);
		setEditando(true);
	};

	const cancelar = () => {
		setError(undefined);
		setEditando(false);
	};

	const guardar = (evento: React.FormEvent<HTMLFormElement>) => {
		evento.preventDefault();
		const resultado = crearSchemaFechaNacimiento().safeParse(valor);
		if (!resultado.success) {
			setError(resultado.error.issues[0]?.message ?? "Fecha inválida");
			return;
		}
		setError(undefined);
		const siguiente = resultado.data === "" ? null : resultado.data;
		actualizar.mutate(siguiente, {
			onSuccess: () => setEditando(false),
		});
	};

	return (
		<div className="grid gap-1 py-3 sm:grid-cols-3">
			<dt className="text-tinta-tenue">Fecha de nacimiento</dt>
			<dd className="sm:col-span-2">
				{editando ? (
					<form className="space-y-2.5" onSubmit={guardar} noValidate>
						<div className="flex flex-col gap-2 sm:flex-row sm:items-start">
							<div className="flex-1 sm:max-w-xs">
								<Input
									type="date"
									aria-label="Fecha de nacimiento"
									min={`${ANIO_MINIMO_NACIMIENTO}-01-01`}
									max={fechaLocalIso(new Date())}
									value={valor}
									onChange={(e) => {
										setValor(e.target.value);
										if (error) setError(undefined);
									}}
									error={error}
									helperText="Opcional. Solo visible para ti."
								/>
							</div>
							<div className="flex gap-2">
								<Button
									type="submit"
									size="sm"
									isLoading={actualizar.isPending}
								>
									Guardar
								</Button>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={cancelar}
									disabled={actualizar.isPending}
								>
									Cancelar
								</Button>
							</div>
						</div>
					</form>
				) : (
					<div className="flex flex-wrap items-center justify-between gap-2">
						<div>
							<span className="text-tinta">
								{isPending
									? "Cargando…"
									: isError
										? "No disponible"
										: fechaActual
											? formatearFechaCivil(fechaActual)
											: "Sin configurar"}
							</span>
							<p className="text-xs text-tinta-tenue">Solo visible para ti.</p>
						</div>
						{!isPending && !isError && (
							<div className="flex gap-1.5">
								<Button variant="outline" size="sm" onClick={abrirEdicion}>
									<Pencil className="h-3.5 w-3.5" />
									{fechaActual ? "Editar" : "Añadir"}
								</Button>
								{fechaActual && (
									<Button
										variant="dangerGhost"
										size="sm"
										aria-label="Quitar fecha de nacimiento"
										onClick={() => actualizar.mutate(null)}
										disabled={actualizar.isPending}
									>
										<Trash2 className="h-4 w-4" />
									</Button>
								)}
							</div>
						)}
					</div>
				)}
			</dd>
		</div>
	);
}
