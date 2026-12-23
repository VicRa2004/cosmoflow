import { ArrowLeft, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/core/auth/store";
import { usePermisos } from "@/core/auth/usePermisos";
import { useAppForm } from "@/core/components/form/useAppForm";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import type { NotaDto } from "../api/notasApi";
import type { ControlNota, Preparar } from "../hooks/useAutoguardadoNota";
import { useBloqueoInactividad } from "../hooks/useBloqueoInactividad";
import { abrir, cifrar, derivarLlave, type Llave } from "../utils/cifrado";
import { AccionesNota } from "./AccionesNota";
import { ContrasenaNuevaDialog } from "./ContrasenaNuevaDialog";
import { NotaForm } from "./NotaForm";

/**
 * Una nota cifrada: pide la contraseña y, abierta, la edita cifrando en cada guardado.
 * El texto y la clave viven solo en este componente: al salir de la nota se pierden.
 */
export function NotaCifrada({
	nota,
	onVolver,
}: {
	nota: NotaDto;
	onVolver: () => void;
}) {
	const { puede } = usePermisos();
	const autenticado = useAuthStore((s) => s.isAuthenticated);
	const [texto, setTexto] = useState<string | null>(null);
	const llave = useRef<Llave | null>(null);
	const control = useRef<ControlNota | null>(null);
	const bloqueando = useRef(false);
	const [cambiando, setCambiando] = useState(false);
	const [quitando, setQuitando] = useState(false);
	const [quitandoEnCurso, setQuitandoEnCurso] = useState(false);
	const abierta = texto !== null && autenticado;

	const olvidar = () => {
		llave.current = null;
		setTexto(null);
		setCambiando(false);
		setQuitando(false);
	};

	useEffect(() => {
		if (!autenticado) {
			llave.current = null;
			setTexto(null);
		}
	}, [autenticado]);

	const preparar: Preparar = async ({ contenido, ...resto }) => {
		if (!llave.current) throw new Error("La nota está bloqueada");
		return { ...resto, sobre: await cifrar(contenido, llave.current) };
	};

	/** Guarda lo pendiente y olvida la clave; si no se puede guardar, sigue abierta. */
	const bloquear = async () => {
		if (bloqueando.current) return;
		bloqueando.current = true;
		try {
			if (control.current?.pendiente()) {
				// Sin red, la mutación se quedaría en pausa sin fallar.
				if (!navigator.onLine) throw new Error("Sin conexión");
				await control.current.guardar();
				if (control.current?.pendiente()) return;
			}
			olvidar();
		} catch {
			toast.error("No se pudo guardar: la nota sigue sin bloquear", {
				id: "bloqueo-nota",
			});
		} finally {
			bloqueando.current = false;
		}
	};
	useBloqueoInactividad(abierta, bloquear);

	const cambiarContrasena = async (contrasena: string) => {
		const anterior = llave.current;
		const nueva = await derivarLlave(contrasena);
		llave.current = nueva;
		try {
			await control.current?.guardar(preparar);
		} catch (error) {
			llave.current = anterior;
			throw error;
		}
		toast.success("Contraseña cambiada");
	};

	const quitarCifrado = async () => {
		setQuitandoEnCurso(true);
		try {
			await control.current?.guardar(async (datos) => ({
				...datos,
				sobre: null,
			}));
			toast.success("Cifrado quitado");
		} catch {
			// El error ya lo avisa la mutación; sigue cifrada.
		} finally {
			setQuitandoEnCurso(false);
			setQuitando(false);
		}
	};

	if (!abierta || !puede("notas:actualizar")) {
		return (
			<article className="mx-auto max-w-3xl space-y-6">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<Button
						variant="ghost"
						size="sm"
						onClick={onVolver}
						className="-ml-2 px-2 sm:ml-0 sm:px-3"
					>
						<ArrowLeft className="h-4 w-4" />
						Volver
					</Button>
					<div className="flex items-center gap-1.5">
						{abierta ? (
							<Button variant="outline" size="sm" onClick={olvidar}>
								<Lock className="h-4 w-4" />
								Bloquear
							</Button>
						) : (
							<AccionesNota nota={nota} onEliminada={onVolver} />
						)}
					</div>
				</div>
				<h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight break-words text-tinta sm:text-3xl">
					<Lock aria-label="Cifrada" className="h-6 w-6 shrink-0" />
					{nota.titulo}
				</h1>
				{abierta ? (
					// Sin renderizar el markdown: sus enlaces llevarían texto a la URL.
					<pre className="border-t border-borde pt-6 font-sans text-sm whitespace-pre-wrap text-tinta">
						{texto}
					</pre>
				) : (
					<Desbloquear
						sobre={nota.sobre}
						onAbierta={(abierto) => {
							llave.current = abierto.llave;
							setTexto(abierto.texto);
						}}
					/>
				)}
			</article>
		);
	}

	return (
		<>
			<NotaForm
				inicial={nota}
				onGuardada={() => {}}
				onVolver={onVolver}
				cifrado={{
					texto,
					preparar,
					control,
					barra: (
						<div className="flex flex-wrap items-center gap-2 rounded-lg border border-borde bg-superficie px-3 py-2">
							<p className="mr-auto flex items-center gap-1.5 text-xs text-tinta-tenue">
								<Lock aria-hidden className="h-3.5 w-3.5" />
								Nota cifrada. El título no se cifra.
							</p>
							<Button variant="outline" size="sm" onClick={bloquear}>
								Bloquear
							</Button>
							<Button
								variant="ghost"
								size="sm"
								onClick={() => setCambiando(true)}
							>
								Cambiar contraseña
							</Button>
							<Button
								variant="ghost"
								size="sm"
								onClick={() => setQuitando(true)}
							>
								Quitar cifrado
							</Button>
						</div>
					),
				}}
			/>
			<ContrasenaNuevaDialog
				abierto={cambiando}
				titulo="Cambiar contraseña"
				textoConfirmar="Cambiar"
				onCerrar={() => setCambiando(false)}
				onConfirmar={cambiarContrasena}
			/>
			<ConfirmDialog
				abierto={quitando}
				titulo="¿Quitar el cifrado?"
				mensaje="El contenido se guardará en claro en el servidor, como una nota normal."
				textoConfirmar="Quitar cifrado"
				peligroso
				isLoading={quitandoEnCurso}
				onCancelar={() => setQuitando(false)}
				onConfirmar={quitarCifrado}
			/>
		</>
	);
}

function Desbloquear({
	sobre,
	onAbierta,
}: {
	sobre: unknown;
	onAbierta: (abierto: Awaited<ReturnType<typeof abrir>>) => void;
}) {
	const [error, setError] = useState<string>();
	const form = useAppForm({
		defaultValues: { contrasena: "" },
		onSubmit: async ({ value }) => {
			setError(undefined);
			try {
				onAbierta(await abrir(sobre, value.contrasena));
			} catch (e) {
				setError((e as Error).message);
			}
		},
	});
	return (
		<form.AppForm>
			<form.Formulario className="max-w-sm space-y-3 border-t border-borde pt-6">
				<form.AppField name="contrasena">
					{(campo) => (
						<campo.CampoTexto
							label="Contraseña de la nota"
							type="password"
							autoComplete="current-password"
							autoFocus
						/>
					)}
				</form.AppField>
				{error && (
					<p role="alert" className="text-sm font-medium text-rose-400">
						{error}
					</p>
				)}
				<form.BotonEnviar>Desbloquear</form.BotonEnviar>
			</form.Formulario>
		</form.AppForm>
	);
}
