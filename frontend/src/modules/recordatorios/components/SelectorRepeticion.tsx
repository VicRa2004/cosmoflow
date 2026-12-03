import { Input } from "@/core/components/ui/Input";
import { Select } from "@/core/components/ui/Select";
import { cn } from "@/core/utils/cn";
import type { TipoRepeticion } from "../api/recordatoriosApi";
import { TIPOS_REPETICION } from "../schemas/recordatorioSchemas";

const DIAS_SEMANA = [
	{ valor: 1, etiqueta: "L" },
	{ valor: 2, etiqueta: "M" },
	{ valor: 3, etiqueta: "X" },
	{ valor: 4, etiqueta: "J" },
	{ valor: 5, etiqueta: "V" },
	{ valor: 6, etiqueta: "S" },
	{ valor: 7, etiqueta: "D" },
] as const;

const UNIDAD_POR_TIPO: Record<Exclude<TipoRepeticion, "una_vez">, string> = {
	diaria: "día(s)",
	semanal: "semana(s)",
	mensual: "mes(es)",
	anual: "año(s)",
};

interface SelectorRepeticionProps {
	tipoRepeticion: TipoRepeticion;
	intervalo: string;
	diasSemana: number[];
	modoFin: "nunca" | "fecha" | "repeticiones";
	fechaFin: string;
	maxRepeticiones: string;
	errorDias?: string;
	errorIntervalo?: string;
	errorFin?: string;
	onTipoChange: (tipo: TipoRepeticion) => void;
	onIntervaloChange: (valor: string) => void;
	onDiasChange: (dias: number[]) => void;
	onModoFinChange: (modo: "nunca" | "fecha" | "repeticiones") => void;
	onFechaFinChange: (fecha: string) => void;
	onMaxRepeticionesChange: (max: string) => void;
}

export function SelectorRepeticion({
	tipoRepeticion,
	intervalo,
	diasSemana,
	modoFin,
	fechaFin,
	maxRepeticiones,
	errorDias,
	errorIntervalo,
	errorFin,
	onTipoChange,
	onIntervaloChange,
	onDiasChange,
	onModoFinChange,
	onFechaFinChange,
	onMaxRepeticionesChange,
}: SelectorRepeticionProps) {
	const alternarDia = (dia: number) => {
		const existe = diasSemana.includes(dia);
		const siguientes = existe
			? diasSemana.filter((d) => d !== dia)
			: [...diasSemana, dia].sort((a, b) => a - b);
		onDiasChange(siguientes);
	};

	return (
		<div className="space-y-3 rounded-lg border border-borde bg-fondo/50 p-3">
			<div className="grid gap-3 sm:grid-cols-2">
				<Select
					label="Repetición"
					value={tipoRepeticion}
					onChange={(e) => onTipoChange(e.target.value as TipoRepeticion)}
				>
					{TIPOS_REPETICION.map((op) => (
						<option key={op.valor} value={op.valor}>
							{op.etiqueta}
						</option>
					))}
				</Select>

				{tipoRepeticion !== "una_vez" && (
					<Input
						label={`Cada (${UNIDAD_POR_TIPO[tipoRepeticion]})`}
						type="number"
						min={1}
						max={365}
						value={intervalo}
						onChange={(e) => onIntervaloChange(e.target.value)}
						error={errorIntervalo}
					/>
				)}
			</div>

			{tipoRepeticion === "semanal" && (
				<div className="space-y-1.5">
					<span className="block text-[13px] font-medium text-tinta-suave">
						Días de la semana
					</span>
					<div className="flex flex-wrap gap-1.5">
						{DIAS_SEMANA.map((dia) => {
							const activo = diasSemana.includes(dia.valor);
							return (
								<button
									key={dia.valor}
									type="button"
									onClick={() => alternarDia(dia.valor)}
									aria-pressed={activo}
									className={cn(
										"flex h-8 w-8 items-center justify-center rounded-md border text-xs font-medium transition-colors",
										activo
											? "border-indigo-500 bg-indigo-600 text-white"
											: "border-borde bg-superficie text-tinta-suave hover:bg-elevada",
									)}
								>
									{dia.etiqueta}
								</button>
							);
						})}
					</div>
					{errorDias && (
						<p className="text-xs font-medium text-rose-400">{errorDias}</p>
					)}
				</div>
			)}

			{tipoRepeticion !== "una_vez" && (
				<div className="grid gap-3 sm:grid-cols-2">
					<Select
						label="Terminar repetición"
						value={modoFin}
						onChange={(e) =>
							onModoFinChange(
								e.target.value as "nunca" | "fecha" | "repeticiones",
							)
						}
					>
						<option value="nunca">Sin fecha de fin</option>
						<option value="fecha">En una fecha</option>
						<option value="repeticiones">Después de N envíos</option>
					</Select>

					{modoFin === "fecha" && (
						<Input
							label="Fecha de fin"
							type="date"
							value={fechaFin}
							onChange={(e) => onFechaFinChange(e.target.value)}
							error={errorFin}
						/>
					)}

					{modoFin === "repeticiones" && (
						<Input
							label="Número de repeticiones"
							type="number"
							min={1}
							max={10000}
							value={maxRepeticiones}
							onChange={(e) => onMaxRepeticionesChange(e.target.value)}
							error={errorFin}
						/>
					)}
				</div>
			)}
		</div>
	);
}
