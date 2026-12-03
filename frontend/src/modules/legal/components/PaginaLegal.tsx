import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AuthLayout } from "@/core/components/layout/AuthLayout";

/** Buzón público para privacidad y bajas (lo exige Google Play). */
export const CORREO_PRIVACIDAD = "privacidad@saasil.mx";

export function Correo() {
	return (
		<a
			href={`mailto:${CORREO_PRIVACIDAD}`}
			className="font-medium text-indigo-400 hover:underline"
		>
			{CORREO_PRIVACIDAD}
		</a>
	);
}

export function Seccion({
	titulo,
	children,
}: {
	titulo: string;
	children: ReactNode;
}) {
	return (
		<section className="space-y-2">
			<h2 className="font-medium text-tinta">{titulo}</h2>
			{children}
		</section>
	);
}

/** Texto público sin sesión: política de privacidad y baja de la cuenta. */
export function PaginaLegal({
	titulo,
	subtitulo,
	children,
}: {
	titulo: string;
	subtitulo: string;
	children: ReactNode;
}) {
	return (
		<AuthLayout title={titulo} subtitle={subtitulo}>
			<div className="space-y-6 text-sm text-tinta-suave [&_li]:ml-4 [&_ul]:list-disc [&_ul]:space-y-1">
				{children}
			</div>
			<div className="mt-8 flex justify-center gap-4 text-sm text-tinta-tenue">
				<Link to="/login" className="hover:text-tinta hover:underline">
					Volver a Cosmoflow
				</Link>
				<Link to="/privacidad" className="hover:text-tinta hover:underline">
					Privacidad
				</Link>
				<Link
					to="/eliminar-cuenta"
					className="hover:text-tinta hover:underline"
				>
					Eliminar la cuenta
				</Link>
			</div>
		</AuthLayout>
	);
}
