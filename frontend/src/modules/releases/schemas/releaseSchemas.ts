import { z } from "zod";
import type { BadgeProps } from "@/core/components/ui/Badge";
import type {
	EstadoRelease,
	PlataformaArtefacto,
	ReleaseDto,
} from "../api/releasesApi";

export const ESTADOS_RELEASE: EstadoRelease[] = [
	"borrador",
	"publicado",
	"archivado",
];

export const ETIQUETA_ESTADO_RELEASE: Record<EstadoRelease, string> = {
	borrador: "Borrador",
	publicado: "Publicado",
	archivado: "Archivado",
};

export const VARIANTE_ESTADO_RELEASE: Record<
	EstadoRelease,
	BadgeProps["variant"]
> = {
	borrador: "warning",
	publicado: "success",
	archivado: "default",
};

export const PLATAFORMAS_ARTEFACTO: PlataformaArtefacto[] = [
	"android",
	"ios",
	"windows",
	"linux",
	"macos",
	"web",
	"recursos",
	"otro",
];

export const ETIQUETA_PLATAFORMA: Record<PlataformaArtefacto, string> = {
	android: "Android",
	ios: "iOS",
	windows: "Windows",
	linux: "Linux",
	macos: "macOS",
	web: "Web",
	recursos: "Recursos",
	otro: "Otro",
};

export const EXTENSIONES_ACEPTADAS_RELEASE =
	".apk,.aab,.ipa,.zip,.exe,.msi,.msix,.AppImage,.appimage,.deb,.rpm,.flatpak,.flatpakref,.tar.gz,.tgz,.tar.xz,.dmg,.pkg,.png,.jpg,.jpeg,.webp,.svg,.pdf,.md,.txt,.json,.yaml,.yml,.csv";

export const releaseFormSchema = z.object({
	version: z
		.string()
		.trim()
		.min(1, "Obligatorio")
		.max(64, "Máximo 64 caracteres")
		.regex(
			/^[A-Za-z0-9._+-]+$/,
			"Solo letras, números, puntos, guiones y + (ej. 0.19.0)",
		),
	titulo: z.string().trim().max(150, "Máximo 150 caracteres"),
	estado: z.enum(["borrador", "publicado", "archivado"]),
	notas: z.string().max(20_000, "Máximo 20 000 caracteres"),
});

export type ReleaseFormValues = z.input<typeof releaseFormSchema>;

export const releaseAFormValues = (
	release?: ReleaseDto,
): ReleaseFormValues => ({
	version: release?.version ?? "",
	titulo: release?.titulo ?? "",
	estado: release?.estado ?? "borrador",
	notas: release?.notas ?? "",
});

export function formatearTamanoBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
