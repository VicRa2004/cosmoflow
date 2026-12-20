import { Select } from "@/core/components/ui/Select";
import { PERIODOS } from "../utils/metricas";

export function SelectorPeriodo({
	semanas,
	onChange,
}: {
	semanas: number;
	onChange: (semanas: number) => void;
}) {
	return (
		<Select
			aria-label="Periodo"
			value={semanas}
			onChange={(e) => onChange(Number(e.target.value))}
		>
			{PERIODOS.map((p) => (
				<option key={p.semanas} value={p.semanas}>
					{p.etiqueta}
				</option>
			))}
		</Select>
	);
}

/** Cargando o error del panel, con el mismo hueco que ocupará. */
export function EstadoMetricas({ error }: { error: unknown }) {
	return (
		<p className="py-16 text-center text-sm text-tinta-tenue">
			{error ? "No se pudieron cargar las métricas." : "Cargando métricas…"}
		</p>
	);
}
