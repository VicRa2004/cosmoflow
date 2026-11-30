import { useAppForm } from "@/core/components/form/useAppForm";
import { Select } from "@/core/components/ui/Select";
import { useOrganizacionesQuery } from "@/modules/organizaciones/hooks/useOrganizacionesQuery";
import type { RecordatorioDto, TipoRepeticion } from "../api/recordatoriosApi";
import { useRecordatoriosMutations } from "../hooks/useRecordatorios";
import {
	formValuesAPayload,
	recordatorioAFormValues,
	recordatorioFormSchema,
	recordatorioFormVacio,
	zonaNavegador,
} from "../schemas/recordatorioSchemas";
import { SelectorDestinatarios } from "./SelectorDestinatarios";
import { SelectorRepeticion } from "./SelectorRepeticion";

const ZONAS_COMUNES = [
	"America/Mexico_City",
	"America/Bogota",
	"America/Lima",
	"America/Santiago",
	"America/Argentina/Buenos_Aires",
	"America/New_York",
	"America/Los_Angeles",
	"Europe/Madrid",
	"Europe/London",
	"UTC",
];

function zonasDisponibles(extra?: string): string[] {
	const actual = zonaNavegador();
	return [...new Set([actual, ...(extra ? [extra] : []), ...ZONAS_COMUNES])];
}

interface RecordatorioFormProps {
	inicial?: RecordatorioDto;
	organizacionInicial?: number;
	onGuardado: () => void;
}

export function RecordatorioForm({
	inicial,
	organizacionInicial,
	onGuardado,
}: RecordatorioFormProps) {
	const { crear, actualizar } = useRecordatoriosMutations();
	const { data: orgs } = useOrganizacionesQuery({ pagina: 1, limite: 50 });
	const zonas = zonasDisponibles(inicial?.zonaHoraria);

	const form = useAppForm({
		defaultValues: inicial
			? recordatorioAFormValues(inicial)
			: recordatorioFormVacio(organizacionInicial),
		validators: { onSubmit: recordatorioFormSchema },
		onSubmit: async ({ value }) => {
			const payload = formValuesAPayload(value);
			if (inicial) {
				const { organizacionId: _org, ...cambios } = payload;
				await actualizar.mutateAsync({ id: inicial.id, datos: cambios });
			} else {
				await crear.mutateAsync(payload);
			}
			onGuardado();
		},
	});

	return (
		<form.AppForm>
			<form.Formulario className="space-y-4">
				<form.AppField name="titulo">
					{(campo) => (
						<campo.CampoTexto
							label="Título"
							placeholder="Ej.: Pagar internet, renovar dominio"
						/>
					)}
				</form.AppField>

				<form.AppField name="descripcion">
					{(campo) => (
						<campo.CampoTexto
							label="Descripción (opcional)"
							placeholder="Detalles adicionales para el aviso..."
						/>
					)}
				</form.AppField>

				{!inicial && (
					<form.AppField name="organizacionId">
						{(campo) => (
							<Select
								label="Ámbito"
								value={campo.state.value}
								onChange={(e) => {
									campo.handleChange(e.target.value);
									form.setFieldValue("destinatarioIds", []);
								}}
							>
								<option value="">Personal (solo para mí)</option>
								{(orgs?.datos ?? []).map((org) => (
									<option key={org.id} value={String(org.id)}>
										Organización: {org.nombre}
									</option>
								))}
							</Select>
						)}
					</form.AppField>
				)}

				<form.Subscribe
					selector={(s) => ({
						orgId: s.values.organizacionId,
						paraTodos: s.values.paraTodos,
						destinatarioIds: s.values.destinatarioIds,
						errorDest: s.fieldMeta.destinatarioIds?.errors[0],
					})}
				>
					{({ orgId, paraTodos, destinatarioIds, errorDest }) =>
						orgId !== "" ? (
							<SelectorDestinatarios
								organizacionId={Number(orgId)}
								paraTodos={paraTodos}
								destinatarioIds={destinatarioIds}
								error={errorDest ? String(errorDest) : undefined}
								onParaTodosChange={(v) => form.setFieldValue("paraTodos", v)}
								onDestinatariosChange={(ids) =>
									form.setFieldValue("destinatarioIds", ids)
								}
							/>
						) : null
					}
				</form.Subscribe>

				<div className="grid gap-3 sm:grid-cols-3">
					<form.AppField name="fechaInicio">
						{(campo) => <campo.CampoTexto label="Fecha" type="date" />}
					</form.AppField>
					<form.AppField name="horaLocal">
						{(campo) => <campo.CampoTexto label="Hora" type="time" />}
					</form.AppField>
					<form.AppField name="zonaHoraria">
						{(campo) => (
							<campo.CampoSelect label="Zona horaria">
								{zonas.map((z) => (
									<option key={z} value={z}>
										{z}
									</option>
								))}
							</campo.CampoSelect>
						)}
					</form.AppField>
				</div>

				<form.Subscribe
					selector={(s) => ({
						tipoRepeticion: s.values.tipoRepeticion,
						intervalo: s.values.intervalo,
						diasSemana: s.values.diasSemana,
						modoFin: s.values.modoFin,
						fechaFin: s.values.fechaFin,
						maxRepeticiones: s.values.maxRepeticiones,
						errDias: s.fieldMeta.diasSemana?.errors[0],
						errInt: s.fieldMeta.intervalo?.errors[0],
						errFin:
							s.fieldMeta.fechaFin?.errors[0] ??
							s.fieldMeta.maxRepeticiones?.errors[0],
					})}
				>
					{(rep) => (
						<SelectorRepeticion
							tipoRepeticion={rep.tipoRepeticion}
							intervalo={rep.intervalo}
							diasSemana={rep.diasSemana}
							modoFin={rep.modoFin}
							fechaFin={rep.fechaFin}
							maxRepeticiones={rep.maxRepeticiones}
							errorDias={rep.errDias ? String(rep.errDias) : undefined}
							errorIntervalo={rep.errInt ? String(rep.errInt) : undefined}
							errorFin={rep.errFin ? String(rep.errFin) : undefined}
							onTipoChange={(t: TipoRepeticion) =>
								form.setFieldValue("tipoRepeticion", t)
							}
							onIntervaloChange={(v) => form.setFieldValue("intervalo", v)}
							onDiasChange={(d) => form.setFieldValue("diasSemana", d)}
							onModoFinChange={(m) => form.setFieldValue("modoFin", m)}
							onFechaFinChange={(f) => form.setFieldValue("fechaFin", f)}
							onMaxRepeticionesChange={(m) =>
								form.setFieldValue("maxRepeticiones", m)
							}
						/>
					)}
				</form.Subscribe>

				<div className="flex justify-end pt-1">
					<form.BotonEnviar>
						{inicial ? "Guardar cambios" : "Crear recordatorio"}
					</form.BotonEnviar>
				</div>
			</form.Formulario>
		</form.AppForm>
	);
}
