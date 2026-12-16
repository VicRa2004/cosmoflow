import { useId } from "react";
import { useAppForm } from "@/core/components/form/useAppForm";
import { Button } from "@/core/components/ui/Button";
import { Dialog } from "@/core/components/ui/Dialog";
import { cn } from "@/core/utils/cn";
import type { CrearReleaseInput, ReleaseDto } from "../api/releasesApi";
import {
	ESTADOS_RELEASE,
	ETIQUETA_ESTADO_RELEASE,
	releaseAFormValues,
	releaseFormSchema,
} from "../schemas/releaseSchemas";

export function ReleaseFormDialog({
	abierto,
	editando,
	onCerrar,
	onGuardar,
}: {
	abierto: boolean;
	editando?: ReleaseDto;
	onCerrar: () => void;
	onGuardar: (datos: CrearReleaseInput) => Promise<unknown>;
}) {
	const notasId = useId();
	const form = useAppForm({
		defaultValues: releaseAFormValues(editando),
		validators: { onSubmit: releaseFormSchema },
		onSubmit: async ({ value }) => {
			await onGuardar(releaseFormSchema.parse(value));
			onCerrar();
		},
	});

	return (
		<Dialog
			abierto={abierto}
			onCerrar={onCerrar}
			titulo={editando ? `Editar release ${editando.version}` : "Nuevo release"}
			descripcion="Agrupa aquí los binarios, instaladores y recursos de una versión."
		>
			<form.AppForm>
				<form.Formulario className="space-y-4">
					<div className="grid gap-3 sm:grid-cols-2">
						<form.AppField name="version">
							{(campo) => (
								<campo.CampoTexto
									label="Versión"
									placeholder="0.19.0"
									autoFocus
								/>
							)}
						</form.AppField>
						<form.AppField name="estado">
							{(campo) => (
								<campo.CampoSelect label="Estado">
									{ESTADOS_RELEASE.map((estado) => (
										<option key={estado} value={estado}>
											{ETIQUETA_ESTADO_RELEASE[estado]}
										</option>
									))}
								</campo.CampoSelect>
							)}
						</form.AppField>
					</div>

					<form.AppField name="titulo">
						{(campo) => (
							<campo.CampoTexto
								label="Título (opcional)"
								placeholder="Release para Google Play y escritorio"
							/>
						)}
					</form.AppField>

					<form.AppField name="notas">
						{(campo) => (
							<div className="space-y-1.5">
								<label
									htmlFor={notasId}
									className="block text-[13px] font-medium text-tinta-suave"
								>
									Notas de versión (Markdown)
								</label>
								<textarea
									id={notasId}
									rows={5}
									value={campo.state.value}
									onChange={(e) => campo.handleChange(e.target.value)}
									onBlur={campo.handleBlur}
									placeholder="- Qué cambió en este build&#10;- Instrucciones de despliegue"
									className={cn(
										"w-full rounded-md border border-borde bg-superficie px-3 py-2 text-sm text-tinta placeholder:text-tinta-tenue",
										"focus:border-indigo-500 focus:ring-3 focus:ring-indigo-500/20 focus:outline-none",
									)}
								/>
							</div>
						)}
					</form.AppField>

					<div className="flex justify-end gap-2 pt-2">
						<Button type="button" variant="ghost" onClick={onCerrar}>
							Cancelar
						</Button>
						<form.BotonEnviar>
							{editando ? "Guardar cambios" : "Crear release"}
						</form.BotonEnviar>
					</div>
				</form.Formulario>
			</form.AppForm>
		</Dialog>
	);
}
