import { toast } from "sonner";
import { z } from "zod";
import { useAppForm } from "@/core/components/form/useAppForm";
import { Dialog } from "@/core/components/ui/Dialog";
import { MIN_CONTRASENA } from "../utils/cifrado";

const schema = z
	.object({
		contrasena: z
			.string()
			.min(MIN_CONTRASENA, `Mínimo ${MIN_CONTRASENA} caracteres`),
		confirmacion: z.string(),
	})
	.refine((v) => v.contrasena === v.confirmacion, {
		path: ["confirmacion"],
		message: "No coinciden",
	});

interface Props {
	abierto: boolean;
	titulo: string;
	textoConfirmar: string;
	onCerrar: () => void;
	onConfirmar: (contrasena: string) => Promise<void>;
}

/** Pide una contraseña nueva (dos veces) y avisa de lo que el cifrado no hace. */
export function ContrasenaNuevaDialog({
	abierto,
	titulo,
	onCerrar,
	...props
}: Props) {
	return (
		<Dialog abierto={abierto} onCerrar={onCerrar} titulo={titulo}>
			{/* `Dialog` solo monta el contenido abierto: al cerrar se olvida lo escrito. */}
			{abierto && <Formulario onCerrar={onCerrar} {...props} />}
		</Dialog>
	);
}

function Formulario({
	textoConfirmar,
	onCerrar,
	onConfirmar,
}: Omit<Props, "abierto" | "titulo">) {
	const form = useAppForm({
		defaultValues: { contrasena: "", confirmacion: "" },
		validators: { onSubmit: schema },
		onSubmit: async ({ value }) => {
			try {
				await onConfirmar(value.contrasena);
				onCerrar();
			} catch (error) {
				// Los de la API ya los avisa la mutación.
				if (error instanceof Error && !("isAxiosError" in error))
					toast.error(error.message);
			}
		},
	});
	return (
		<form.AppForm>
			<form.Formulario className="space-y-4">
				<ul className="list-disc space-y-1 pl-5 text-sm text-tinta-tenue">
					<li>
						<strong className="text-tinta">
							Si pierdes la contraseña no hay forma de recuperar la nota.
						</strong>
					</li>
					<li>
						El título y los archivos adjuntos no se cifran: no pongas nada
						sensible en ellos.
					</li>
					<li>Se borra el historial de versiones.</li>
					<li>
						Las copias de seguridad anteriores pueden conservar el texto
						antiguo.
					</li>
				</ul>
				<form.AppField name="contrasena">
					{(campo) => (
						<campo.CampoTexto
							label="Contraseña"
							type="password"
							autoComplete="new-password"
							// `showModal()` enfoca el control con el atributo `autofocus`, que el
							// `autoFocus` de React no escribe; sin él, enfoca «Cerrar».
							ref={(input) => input?.setAttribute("autofocus", "")}
						/>
					)}
				</form.AppField>
				<form.AppField name="confirmacion">
					{(campo) => (
						<campo.CampoTexto
							label="Repite la contraseña"
							type="password"
							autoComplete="new-password"
						/>
					)}
				</form.AppField>
				<div className="flex justify-end">
					<form.BotonEnviar>{textoConfirmar}</form.BotonEnviar>
				</div>
			</form.Formulario>
		</form.AppForm>
	);
}
