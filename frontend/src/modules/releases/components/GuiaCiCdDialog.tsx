import { Link } from "@tanstack/react-router";
import { Button } from "@/core/components/ui/Button";
import { Dialog } from "@/core/components/ui/Dialog";
import type { AmbitoProyectoReleases } from "../api/releasesApi";
import { BotonCopiar } from "./BotonCopiar";

export function GuiaCiCdDialog({
	abierto,
	onCerrar,
	ambito,
}: {
	abierto: boolean;
	onCerrar: () => void;
	ambito: AmbitoProyectoReleases;
}) {
	const origen =
		typeof window !== "undefined"
			? window.location.origin
			: "https://tu-cosmoflow";
	const endpoint = `${origen}/api/organizaciones/${ambito.organizacionId}/proyectos/${ambito.proyectoId}/releases`;

	const comandoCrear = `RELEASE_ID=$(curl -sS -X POST "${endpoint}" \\
  -H "Authorization: Bearer $COSMOFLOW_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"version":"0.19.0","titulo":"Release 0.19.0","estado":"publicado"}' \\
  | jq -r '.id')`;

	const comandoSubir = `curl -fS -X POST "${endpoint}/$RELEASE_ID/artefactos" \\
  -H "Authorization: Bearer $COSMOFLOW_TOKEN" \\
  -F "archivo=@cosmoflow-0.19.0.aab"`;

	return (
		<Dialog
			abierto={abierto}
			onCerrar={onCerrar}
			titulo="Subir builds desde CI/CD o terminal"
			descripcion="Genera un token personal en tu perfil y úsalo en GitHub Actions o scripts locales para publicar aquí sin pasar por Drive."
			className="max-w-2xl"
		>
			<div className="space-y-4 text-sm">
				<div className="space-y-1.5">
					<div className="flex items-center justify-between gap-2">
						<span className="font-medium text-tinta-suave">
							1. Crear el release y obtener su ID
						</span>
						<BotonCopiar
							texto={comandoCrear}
							etiqueta="Copiar comando para crear release"
							textoVisible="Copiar"
						/>
					</div>
					<pre className="overflow-x-auto rounded-md border border-borde bg-fondo p-3 font-mono text-xs text-tinta-suave">
						<code>{comandoCrear}</code>
					</pre>
				</div>

				<div className="space-y-1.5">
					<div className="flex items-center justify-between gap-2">
						<span className="font-medium text-tinta-suave">
							2. Subir artefactos (`.aab`, `.apk`, `.exe`, `.AppImage`, etc.)
						</span>
						<BotonCopiar
							texto={comandoSubir}
							etiqueta="Copiar comando para subir artefacto"
							textoVisible="Copiar"
						/>
					</div>
					<pre className="overflow-x-auto rounded-md border border-borde bg-fondo p-3 font-mono text-xs text-tinta-suave">
						<code>{comandoSubir}</code>
					</pre>
				</div>

				<p className="text-xs text-tinta-tenue">
					Puedes crear tu token en{" "}
					<Link
						to="/perfil/conexiones"
						onClick={onCerrar}
						className="text-indigo-400 underline underline-offset-2 hover:text-indigo-300"
					>
						Perfil → Conexiones y tokens
					</Link>
					. Si limitas sus alcances, dale al menos{" "}
					<code>organizaciones:escribir</code>.
				</p>

				<div className="flex justify-end">
					<Button type="button" variant="outline" onClick={onCerrar}>
						Cerrar
					</Button>
				</div>
			</div>
		</Dialog>
	);
}
