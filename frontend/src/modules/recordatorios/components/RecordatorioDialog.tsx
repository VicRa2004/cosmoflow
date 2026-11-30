import { Dialog } from "@/core/components/ui/Dialog";
import type { RecordatorioDto } from "../api/recordatoriosApi";
import { RecordatorioForm } from "./RecordatorioForm";

interface RecordatorioDialogProps {
	abierto: boolean;
	inicial?: RecordatorioDto;
	organizacionInicial?: number;
	onCerrar: () => void;
}

export function RecordatorioDialog({
	abierto,
	inicial,
	organizacionInicial,
	onCerrar,
}: RecordatorioDialogProps) {
	return (
		<Dialog
			abierto={abierto}
			onCerrar={onCerrar}
			titulo={inicial ? "Editar recordatorio" : "Nuevo recordatorio"}
			className="max-w-xl"
		>
			{abierto && (
				<RecordatorioForm
					key={inicial ? `edit-${inicial.id}` : "nuevo"}
					inicial={inicial}
					organizacionInicial={organizacionInicial}
					onGuardado={onCerrar}
				/>
			)}
		</Dialog>
	);
}
