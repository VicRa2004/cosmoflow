import { useNavigate } from "@tanstack/react-router";
import { Copy, Download, History, Lock, Pin, Trash2 } from "lucide-react";
import { useState } from "react";
import { usePermisos } from "@/core/auth/usePermisos";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { MenuAcciones } from "@/core/components/ui/MenuAcciones";
import type { NotaDto } from "../api/notasApi";
import {
	useDuplicarNotaMutation,
	useEliminarNotaMutation,
	useFijarNotaMutation,
} from "../hooks/useNotasMutation";
import { descargarNotaMd } from "../utils/exportar";
import { HistorialNotaDialog } from "./HistorialNotaDialog";

/** Fijar, duplicar, historial, descargar en `.md` y eliminar: cabecera de la nota, en edición y en lectura. */
export function AccionesNota({
	nota,
	onEliminada,
	onRestaurada,
	onCifrar,
}: {
	nota: NotaDto;
	onEliminada: () => void;
	/** Tras restaurar una versión (el editor se recarga con ella). */
	onRestaurada?: (nota: NotaDto) => void;
	/** Solo al editar una personal sin cifrar. */
	onCifrar?: () => void;
}) {
	const navigate = useNavigate();
	const { puede } = usePermisos();
	const eliminar = useEliminarNotaMutation();
	const duplicar = useDuplicarNotaMutation();
	const fijar = useFijarNotaMutation();
	const [confirmando, setConfirmando] = useState(false);
	const [historial, setHistorial] = useState(false);

	const alternarFijada = () =>
		fijar.mutate({ id: nota.id, isFijada: !nota.isFijada });
	const duplicarNota = () =>
		duplicar.mutate(nota.id, {
			onSuccess: (copia) =>
				navigate({
					to: "/notas/$id",
					params: { id: String(copia.id) },
				}),
		});

	return (
		<>
			<div className="sm:hidden">
				<MenuAcciones
					etiqueta="Acciones de la nota"
					acciones={[
						puede("notas:actualizar") && {
							etiqueta: nota.isFijada ? "Desfijar nota" : "Fijar nota",
							icono: Pin,
							onClick: alternarFijada,
						},
						puede("notas:crear") && {
							etiqueta: "Duplicar nota",
							icono: Copy,
							onClick: duplicarNota,
						},
						!!onCifrar && {
							etiqueta: "Cifrar con contraseña",
							icono: Lock,
							onClick: onCifrar,
						},
						// Una cifrada no tiene historial ni texto que descargar.
						!nota.isCifrada && {
							etiqueta: "Historial de versiones",
							icono: History,
							onClick: () => setHistorial(true),
						},
						!nota.isCifrada && {
							etiqueta: "Descargar .md",
							icono: Download,
							onClick: () => descargarNotaMd(nota),
						},
						puede("notas:eliminar") && {
							etiqueta: "Eliminar",
							icono: Trash2,
							peligrosa: true,
							onClick: () => setConfirmando(true),
						},
					]}
				/>
			</div>
			<div className="hidden sm:contents">
				{puede("notas:actualizar") && (
					<Button
						variant="ghost"
						size="sm"
						aria-label={nota.isFijada ? "Desfijar nota" : "Fijar nota"}
						title={nota.isFijada ? "Desfijar" : "Fijar"}
						isLoading={fijar.isPending}
						onClick={alternarFijada}
					>
						<Pin
							className={nota.isFijada ? "h-4 w-4 text-indigo-400" : "h-4 w-4"}
						/>
					</Button>
				)}
				{puede("notas:crear") && (
					<Button
						variant="ghost"
						size="sm"
						aria-label="Duplicar nota"
						title="Duplicar"
						isLoading={duplicar.isPending}
						onClick={duplicarNota}
					>
						<Copy className="h-4 w-4" />
					</Button>
				)}
				{onCifrar && (
					<Button
						variant="ghost"
						size="sm"
						aria-label="Cifrar con contraseña"
						title="Cifrar con contraseña"
						onClick={onCifrar}
					>
						<Lock className="h-4 w-4" />
					</Button>
				)}
				{!nota.isCifrada && (
					<>
						<Button
							variant="ghost"
							size="sm"
							aria-label="Historial de versiones"
							title="Historial"
							onClick={() => setHistorial(true)}
						>
							<History className="h-4 w-4" />
						</Button>
						<Button
							variant="ghost"
							size="sm"
							aria-label="Descargar .md"
							title="Descargar .md"
							onClick={() => descargarNotaMd(nota)}
						>
							<Download className="h-4 w-4" />
						</Button>
					</>
				)}
				{puede("notas:eliminar") && (
					<Button
						variant="dangerGhost"
						size="sm"
						aria-label="Eliminar"
						title="Eliminar"
						onClick={() => setConfirmando(true)}
					>
						<Trash2 className="h-4 w-4" />
					</Button>
				)}
			</div>
			<HistorialNotaDialog
				nota={nota}
				abierto={historial}
				onCerrar={() => setHistorial(false)}
				onRestaurada={onRestaurada}
			/>
			<ConfirmDialog
				abierto={confirmando}
				titulo="¿Eliminar nota?"
				mensaje="Irá a la papelera, donde podrás restaurarla durante 30 días."
				textoConfirmar="Eliminar"
				peligroso
				isLoading={eliminar.isPending}
				onCancelar={() => setConfirmando(false)}
				onConfirmar={() => eliminar.mutate(nota.id, { onSuccess: onEliminada })}
			/>
		</>
	);
}
