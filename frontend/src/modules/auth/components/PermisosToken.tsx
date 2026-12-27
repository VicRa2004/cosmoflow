import { useState } from "react";
import { Button } from "@/core/components/ui/Button";
import { Checkbox } from "@/core/components/ui/Checkbox";
import { Select } from "@/core/components/ui/Select";
import type { TokenPersonal } from "../api/authApi";
import { useCambiarAlcancesTokenMutation } from "../hooks/useTokensPersonales";
import {
	AREAS_TOKEN,
	alcancesDesdeNiveles,
	coincidePreset,
	type NivelAreaToken,
	nivelesDesdeAlcances,
	PRESETS_ALCANCES,
} from "../utils/alcancesToken";

/** Limita lo que puede hacer un token o una conexión con un asistente, por área. */
export function PermisosToken({
	token,
	onCerrar,
}: {
	token: TokenPersonal;
	onCerrar: () => void;
}) {
	const cambiar = useCambiarAlcancesTokenMutation();
	const [completo, setCompleto] = useState(token.alcances === null);
	const [niveles, setNiveles] = useState(() =>
		nivelesDesdeAlcances(token.alcances ?? []),
	);

	const alcances = alcancesDesdeNiveles(niveles);
	const sinNada = !completo && alcances.length === 0;

	return (
		<fieldset className="mt-3 space-y-3 rounded-lg border border-borde p-3">
			<legend className="px-1 text-xs font-medium text-tinta-suave">
				Permisos de «{token.nombre}»
			</legend>
			<Checkbox
				label="Acceso completo (los mismos permisos que tu cuenta)"
				checked={completo}
				onChange={(e) => setCompleto(e.target.checked)}
			/>
			<div className="space-y-1.5">
				<p className="text-xs font-medium text-tinta-tenue">Presets rápidos</p>
				<div className="flex flex-wrap gap-1.5">
					{PRESETS_ALCANCES.map((preset) => {
						const activo = !completo && coincidePreset(alcances, preset);
						return (
							<Button
								key={preset.id}
								type="button"
								size="sm"
								variant={activo ? "secondary" : "ghost"}
								aria-pressed={activo}
								title={preset.descripcion}
								className={
									activo ? "border border-indigo-500/40 text-indigo-300" : ""
								}
								onClick={() => {
									setCompleto(false);
									setNiveles(nivelesDesdeAlcances(preset.alcances));
								}}
							>
								{preset.nombre}
							</Button>
						);
					})}
				</div>
			</div>
			{!completo && (
				<div className="grid gap-3 sm:grid-cols-2">
					{AREAS_TOKEN.map(({ clave, nombre, soloLectura }) => (
						<Select
							key={clave}
							label={nombre}
							value={niveles[clave]}
							onChange={(e) =>
								setNiveles({
									...niveles,
									[clave]: e.target.value as NivelAreaToken,
								})
							}
						>
							<option value="">Sin acceso</option>
							<option value="leer">Solo leer</option>
							{!soloLectura && (
								<option value="escribir">Leer y modificar</option>
							)}
						</Select>
					))}
				</div>
			)}
			{sinNada && (
				<p role="alert" className="text-xs text-rose-400">
					Elige al menos un permiso.
				</p>
			)}
			<p className="text-xs text-tinta-tenue">
				Nunca dan más de lo que tu cuenta puede hacer. El cambio se aplica en la
				siguiente petición.
			</p>
			<div className="flex gap-2">
				<Button
					type="button"
					size="sm"
					disabled={sinNada}
					isLoading={cambiar.isPending}
					onClick={() =>
						cambiar.mutate(
							{ id: token.id, alcances: completo ? null : alcances },
							{ onSuccess: onCerrar },
						)
					}
				>
					Guardar permisos
				</Button>
				<Button type="button" variant="ghost" size="sm" onClick={onCerrar}>
					Cancelar
				</Button>
			</div>
		</fieldset>
	);
}
