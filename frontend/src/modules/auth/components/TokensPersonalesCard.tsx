import { KeyRound } from "lucide-react";
import { useState } from "react";
import { useAppForm } from "@/core/components/form/useAppForm";
import { BotonCopiar } from "@/core/components/ui/BotonCopiar";
import { Button } from "@/core/components/ui/Button";
import {
	Card,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/core/components/ui/Card";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Select } from "@/core/components/ui/Select";
import { Spinner } from "@/core/components/ui/Spinner";
import type { TokenPersonal } from "../api/authApi";
import { PermisosToken } from "./PermisosToken";
import {
	useCrearTokenPersonalMutation,
	useRevocarTokenPersonalMutation,
	useTokensPersonalesQuery,
} from "../hooks/useTokensPersonales";
import { tokenPersonalSchema } from "../schemas/authSchemas";
import { PRESETS_ALCANCES, resumirAlcances } from "../utils/alcancesToken";

/** El valor se pierde al cerrar o recargar: en el servidor solo queda su hash. */
function TokenRecienCreado({
	token,
	onCerrar,
}: {
	token: string;
	onCerrar: () => void;
}) {
	return (
		<div className="space-y-3 rounded-lg border border-borde p-4">
			<p className="text-sm font-medium text-tinta-suave" role="status">
				Copia el token ahora: no se volverá a mostrar.
			</p>
			<code className="block break-all rounded-md bg-elevada p-3 font-mono text-xs select-all">
				{token}
			</code>
			<div className="flex gap-2">
				<BotonCopiar texto={token} />
				<Button variant="ghost" size="sm" onClick={onCerrar}>
					Ya lo he guardado
				</Button>
			</div>
		</div>
	);
}

/** Tokens para clientes de la API; las conexiones de asistentes (MCP) también aparecen aquí. */
export function TokensPersonalesCard() {
	const { data: tokens, error } = useTokensPersonalesQuery();
	const crear = useCrearTokenPersonalMutation();
	const revocar = useRevocarTokenPersonalMutation();
	const [aRevocar, setARevocar] = useState<TokenPersonal | null>(null);
	const [editando, setEditando] = useState<number | null>(null);
	const [presetInicial, setPresetInicial] = useState<string>("completo");

	const form = useAppForm({
		defaultValues: { nombre: "" },
		validators: { onSubmit: tokenPersonalSchema },
		onSubmit: async ({ value, formApi }) => {
			const preset = PRESETS_ALCANCES.find((p) => p.id === presetInicial);
			await crear.mutateAsync({
				nombre: value.nombre,
				alcances: preset ? [...preset.alcances] : null,
			});
			formApi.reset();
			setPresetInicial("completo");
		},
	});

	return (
		<Card className="space-y-4">
			<CardHeader className="pb-0">
				<CardTitle className="text-lg">Tokens personales</CardTitle>
				<CardDescription>
					Cada asistente conectado y cada token de la API aparece aquí, con tus
					mismos permisos salvo que los limites en «Permisos» (p. ej. solo
					leer). Las conexiones de asistentes se renuevan solas y se revocan
					tras 90 días sin uso; los tokens creados a mano no caducan.
				</CardDescription>
			</CardHeader>

			{crear.data && (
				<TokenRecienCreado token={crear.data.token} onCerrar={crear.reset} />
			)}

			<form.AppForm>
				<form.Formulario className="grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
					<div className="min-w-0">
						<form.AppField name="nombre">
							{(campo) => (
								<campo.CampoTexto
									label="Nombre"
									placeholder="Ej.: Claude Code"
									autoComplete="off"
								/>
							)}
						</form.AppField>
					</div>
					<Select
						label="Permisos iniciales"
						value={presetInicial}
						onChange={(e) => setPresetInicial(e.target.value)}
					>
						<option value="completo">Acceso completo</option>
						{PRESETS_ALCANCES.map((preset) => (
							<option key={preset.id} value={preset.id}>
								{preset.nombre}
							</option>
						))}
					</Select>
					<form.BotonEnviar className="shrink-0">
						<KeyRound className="h-4 w-4" />
						Crear token
					</form.BotonEnviar>
				</form.Formulario>
			</form.AppForm>

			{error ? (
				<p className="text-sm text-rose-400">
					No se pudieron cargar tus tokens.
				</p>
			) : !tokens ? (
				<div className="flex justify-center py-4 text-tinta-tenue">
					<Spinner />
				</div>
			) : tokens.length === 0 ? (
				<p className="text-sm text-tinta-tenue">Aún no tienes tokens.</p>
			) : (
				<ul className="divide-y divide-borde">
					{tokens.map((token) => (
						<li key={token.id} className="py-3">
							<div className="flex items-center justify-between gap-3">
								<div className="min-w-0">
									<p className="truncate text-sm text-tinta-suave">
										{token.nombre}
									</p>
									<p className="text-xs text-tinta-tenue">
										<span className="font-mono">…{token.pista}</span> · creado
										el {new Date(token.createdAt).toLocaleDateString()} ·{" "}
										{token.ultimoUsoEn
											? `último uso el ${new Date(token.ultimoUsoEn).toLocaleString()}`
											: "sin usar"}{" "}
										· {resumirAlcances(token.alcances)}
									</p>
								</div>
								<div className="flex shrink-0 gap-1">
									<Button
										variant="ghost"
										size="sm"
										aria-expanded={editando === token.id}
										onClick={() =>
											setEditando(editando === token.id ? null : token.id)
										}
									>
										Permisos
									</Button>
									<Button
										variant="dangerGhost"
										size="sm"
										onClick={() => setARevocar(token)}
									>
										Revocar
									</Button>
								</div>
							</div>
							{editando === token.id && (
								<PermisosToken
									token={token}
									onCerrar={() => setEditando(null)}
								/>
							)}
						</li>
					))}
				</ul>
			)}

			<ConfirmDialog
				abierto={aRevocar !== null}
				titulo="Revocar token"
				mensaje={`«${aRevocar?.nombre}» dejará de funcionar al instante. Esta acción no se puede deshacer.`}
				textoConfirmar="Revocar"
				peligroso
				isLoading={revocar.isPending}
				onConfirmar={() => {
					if (!aRevocar) return;
					revocar.mutate(aRevocar.id, {
						onSettled: () => setARevocar(null),
					});
				}}
				onCancelar={() => setARevocar(null)}
			/>
		</Card>
	);
}
