import { Bot } from "lucide-react";
import { cn } from "@/core/utils/cn";

interface InsigniaOrigenProps {
	tokenPersonalId?: number | null;
	clienteNombre?: string | null;
	className?: string;
}

/**
 * Insignia discreta para distinguir acciones realizadas mediante un token personal
 * o un agente (MCP / CI) frente a una sesión humana normal.
 */
export function InsigniaOrigen({
	tokenPersonalId,
	clienteNombre,
	className,
}: InsigniaOrigenProps) {
	const nombre = clienteNombre?.trim();
	if (tokenPersonalId == null && !nombre) return null;

	const etiqueta = nombre ? `vía ${nombre}` : "vía token";

	return (
		<span
			title={
				tokenPersonalId != null
					? `Acción realizada mediante token personal #${tokenPersonalId}`
					: "Acción realizada mediante token personal o agente"
			}
			className={cn(
				"inline-flex items-center gap-1 rounded-full border border-borde bg-elevada px-1.5 py-0.5 text-[11px] font-medium leading-none text-tinta-suave",
				className,
			)}
		>
			<Bot className="h-3 w-3 shrink-0 text-tinta-tenue" aria-hidden="true" />
			<span className="max-w-32 truncate">{etiqueta}</span>
		</span>
	);
}
