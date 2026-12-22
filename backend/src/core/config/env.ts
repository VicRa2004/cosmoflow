import { z } from "zod";

/** Secretos de ejemplo del repo: nunca válidos en producción. */
const EXAMPLE_JWT_SECRETS = new Set([
	"supersecret_local_key_change_in_prod",
	"cambia_este_secreto_por_uno_de_32_caracteres_o_mas",
]);

const EnvSchema = z
	.object({
		PORT: z.coerce.number("El puerto debe ser un numero").default(3000),
		NODE_ENV: z.enum(["dev", "prod", "test"]).default("dev"),
		DATABASE_URL: z.url("DATABASE_URL debe ser una URL valida"),
		JWT_SECRET: z
			.string("JWT_SECRET es obligatorio")
			.min(32, "JWT_SECRET debe tener al menos 32 caracteres"),
		// Clave con la que se cifran los secretos TOTP (2FA). Sin ella se deriva de
		// JWT_SECRET; definirla permite rotar JWT_SECRET sin invalidar el 2FA.
		DOS_PASOS_CLAVE: z
			.string()
			.min(32, "DOS_PASOS_CLAVE debe tener al menos 32 caracteres")
			.optional(),
		// Orígenes permitidos por CORS, separados por comas.
		CORS_ORIGIN: z
			.string()
			.default("http://localhost:5173")
			.transform((value) => value.split(",").map((origin) => origin.trim())),
		// URL pública del frontend: base de los enlaces de los correos.
		APP_URL: z
			.url("APP_URL debe ser una URL valida")
			.default("http://localhost:5173")
			.transform((url) => url.replace(/\/$/, "")),
		// Con SMTP_HOST se envía por SMTP; si no, por Resend; sin ninguno, a consola (ConsoleMailer).
		SMTP_HOST: z.string().optional(),
		SMTP_PORT: z.coerce.number("SMTP_PORT debe ser un numero").default(587),
		SMTP_USER: z.string().optional(),
		SMTP_PASS: z.string().optional(),
		// true: TLS desde el inicio (puerto 465). false: STARTTLS si el servidor lo ofrece (puerto 587).
		SMTP_SECURE: z.stringbool().default(false),
		RESEND_API_KEY: z.string().optional(),
		MAIL_FROM: z.string().default("Cosmoflow <no-reply@localhost>"),
		// Sin S3_BUCKET los archivos van a disco en STORAGE_DIR (LocalAlmacenamiento).
		STORAGE_DIR: z.string().default("uploads"),
		// Tamaño máximo de un archivo adjunto a una tarea o nota (las imágenes del texto, 5 MB).
		ADJUNTO_MAX_MB: z.coerce.number().positive().default(25),
		// Tamaño máximo de cada artefacto de release (.aab, .apk, instaladores, etc.).
		RELEASE_ARTEFACTO_MAX_MB: z.coerce.number().positive().default(150),
		S3_BUCKET: z.string().optional(),
		S3_ENDPOINT: z.url().optional(),
		S3_REGION: z.string().optional(),
		S3_ACCESS_KEY_ID: z.string().optional(),
		S3_SECRET_ACCESS_KEY: z.string().optional(),
		// Sin las dos, el botón de Google vuelve al login con error.
		GOOGLE_CLIENT_ID: z.string().optional(),
		GOOGLE_CLIENT_SECRET: z.string().optional(),
		// Sin él, el canal Telegram de las notificaciones queda desactivado.
		TELEGRAM_BOT_TOKEN: z.string().optional(),
		// Firebase Cloud Messaging (HTTP v1). Sin las tres, el canal móvil queda desactivado.
		FCM_PROJECT_ID: z.string().optional(),
		FCM_CLIENT_EMAIL: z.string().optional(),
		FCM_PRIVATE_KEY: z.string().optional(),
		// Sentry o GlitchTip; sin él, no se envían errores.
		SENTRY_DSN: z.url("SENTRY_DSN debe ser una URL valida").optional(),
		// Zona IANA en la que se decide qué día es «hoy» (recordatorios de vencimiento).
		ZONA_HORARIA: z
			.string()
			.default("America/Mexico_City")
			.refine((zona) => {
				try {
					new Intl.DateTimeFormat("es", { timeZone: zona });
					return true;
				} catch {
					return false;
				}
			}, "ZONA_HORARIA debe ser una zona IANA, p. ej. America/Mexico_City"),
	})
	.refine(
		(env) =>
			env.NODE_ENV !== "prod" || !EXAMPLE_JWT_SECRETS.has(env.JWT_SECRET),
		{
			message: "JWT_SECRET de ejemplo: define uno propio en producción",
			path: ["JWT_SECRET"],
		},
	);

const envPrev = {
	PORT: process.env.PORT,
	NODE_ENV: process.env.NODE_ENV,
	DATABASE_URL: process.env.DATABASE_URL,
	JWT_SECRET: process.env.JWT_SECRET,
	DOS_PASOS_CLAVE: process.env.DOS_PASOS_CLAVE || undefined,
	CORS_ORIGIN: process.env.CORS_ORIGIN,
	APP_URL: process.env.APP_URL || undefined,
	SMTP_HOST: process.env.SMTP_HOST || undefined,
	SMTP_PORT: process.env.SMTP_PORT || undefined,
	SMTP_USER: process.env.SMTP_USER || undefined,
	SMTP_PASS: process.env.SMTP_PASS || undefined,
	SMTP_SECURE: process.env.SMTP_SECURE || undefined,
	RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
	MAIL_FROM: process.env.MAIL_FROM || undefined,
	STORAGE_DIR: process.env.STORAGE_DIR || undefined,
	ADJUNTO_MAX_MB: process.env.ADJUNTO_MAX_MB || undefined,
	RELEASE_ARTEFACTO_MAX_MB: process.env.RELEASE_ARTEFACTO_MAX_MB || undefined,
	S3_BUCKET: process.env.S3_BUCKET || undefined,
	S3_ENDPOINT: process.env.S3_ENDPOINT || undefined,
	S3_REGION: process.env.S3_REGION || undefined,
	S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID || undefined,
	S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY || undefined,
	GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || undefined,
	GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || undefined,
	TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || undefined,
	FCM_PROJECT_ID: process.env.FCM_PROJECT_ID || undefined,
	FCM_CLIENT_EMAIL: process.env.FCM_CLIENT_EMAIL || undefined,
	FCM_PRIVATE_KEY: process.env.FCM_PRIVATE_KEY || undefined,
	SENTRY_DSN: process.env.SENTRY_DSN || undefined,
	ZONA_HORARIA: process.env.ZONA_HORARIA || undefined,
};

export const env = EnvSchema.parse(envPrev);
