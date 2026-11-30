import { Checkbox } from "@/core/components/ui/Checkbox";
import { Spinner } from "@/core/components/ui/Spinner";
import { cn } from "@/core/utils/cn";
import { useMiembrosQuery } from "@/modules/organizaciones/hooks/useMiembros";

interface SelectorDestinatariosProps {
	organizacionId: number;
	paraTodos: boolean;
	destinatarioIds: number[];
	error?: string;
	onParaTodosChange: (valor: boolean) => void;
	onDestinatariosChange: (ids: number[]) => void;
}

export function SelectorDestinatarios({
	organizacionId,
	paraTodos,
	destinatarioIds,
	error,
	onParaTodosChange,
	onDestinatariosChange,
}: SelectorDestinatariosProps) {
	const { data: miembros, isLoading } = useMiembrosQuery(organizacionId);

	const alternar = (usuarioId: number) => {
		const existe = destinatarioIds.includes(usuarioId);
		const siguientes = existe
			? destinatarioIds.filter((id) => id !== usuarioId)
			: [...destinatarioIds, usuarioId];
		onDestinatariosChange(siguientes);
	};

	return (
		<div className="space-y-3 rounded-lg border border-borde bg-fondo/50 p-3">
			<Checkbox
				label="Enviar a toda la organización"
				checked={paraTodos}
				onChange={(e) => onParaTodosChange(e.target.checked)}
			/>

			{!paraTodos && (
				<div className="space-y-2">
					<span className="block text-[13px] font-medium text-tinta-suave">
						Miembros destinatarios
					</span>
					{isLoading ? (
						<div className="flex justify-center py-3 text-tinta-tenue">
							<Spinner />
						</div>
					) : (
						<div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto">
							{(miembros ?? []).map((m) => {
								const seleccionado = destinatarioIds.includes(m.usuarioId);
								return (
									<button
										key={m.usuarioId}
										type="button"
										onClick={() => alternar(m.usuarioId)}
										aria-pressed={seleccionado}
										className={cn(
											"rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
											seleccionado
												? "border-indigo-500 bg-indigo-600 text-white"
												: "border-borde bg-superficie text-tinta-suave hover:bg-elevada",
										)}
									>
										{m.nombre}
									</button>
								);
							})}
						</div>
					)}
					{error && (
						<p className="text-xs font-medium text-rose-400">{error}</p>
					)}
				</div>
			)}
		</div>
	);
}
