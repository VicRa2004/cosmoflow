import { Link } from "@tanstack/react-router";
import { Correo, PaginaLegal, Seccion } from "../components/PaginaLegal";

/** Política de privacidad pública (web y apps). Si cambia lo que se guarda, actualizarla. */
export function PrivacidadPage() {
	return (
		<PaginaLegal
			titulo="Política de privacidad"
			subtitulo="Qué datos guarda Cosmoflow (web, escritorio y Android) y qué puedes hacer con ellos. Última actualización: 19 de diciembre de 2026."
		>
			<Seccion titulo="Qué datos guardamos">
				<ul>
					<li>
						<strong>Cuenta:</strong> nombre, correo, contraseña (cifrada con
						hash, nunca en claro), foto de perfil si la subes y fecha de
						nacimiento si la indicas (solo la ves tú). Si entras con Google,
						recibimos tu nombre y tu correo de Google.
					</li>
					<li>
						<strong>Tu contenido:</strong> tareas, notas, carpetas, tags,
						comentarios, las imágenes y archivos que adjuntas (con su nombre) y
						las organizaciones, equipos y proyectos en los que participas.
					</li>
					<li>
						<strong>Datos técnicos:</strong> sesiones y tokens de acceso, el
						identificador de notificaciones push del dispositivo (Firebase Cloud
						Messaging), tus preferencias y un registro de actividad (quién
						cambió qué) para el historial de tareas y la seguridad.
					</li>
					<li>
						<strong>Errores:</strong> si la app falla, un informe técnico sin el
						contenido de tus tareas ni notas, para poder corregirlo.
					</li>
				</ul>
			</Seccion>
			<Seccion titulo="Para qué los usamos">
				<p>
					Solo para darte el servicio: guardar y sincronizar tu trabajo entre
					dispositivos, compartirlo con los miembros de tus organizaciones,
					enviarte avisos y correos de la cuenta (verificación, recuperación de
					contraseña, notificaciones que puedes desactivar) y corregir errores.
					No vendemos tus datos, no mostramos publicidad y no usamos analítica
					de terceros.
				</p>
			</Seccion>
			<Seccion titulo="Con quién se comparten">
				<ul>
					<li>
						Con los miembros de las organizaciones, equipos y proyectos donde
						compartes contenido. Lo personal solo lo ves tú.
					</li>
					<li>
						Con proveedores que lo procesan por nosotros: el servidor donde se
						aloja la aplicación, Google Firebase para las notificaciones push,
						el servicio de envío de correo y el servicio de informes de errores.
					</li>
					<li>
						Con integraciones que tú conectes (por ejemplo Telegram, un
						calendario externo o un asistente de IA), solo en lo que autorices.
					</li>
				</ul>
			</Seccion>
			<Seccion titulo="Seguridad y conservación">
				<p>
					Todo viaja cifrado (HTTPS). En el dispositivo, la sesión se guarda en
					el almacenamiento seguro del sistema. Los datos se conservan mientras
					tengas la cuenta; las copias de seguridad se borran solas a los 14
					días.
				</p>
			</Seccion>
			<Seccion titulo="Tus derechos">
				<p>
					Puedes consultar y corregir tus datos en tu perfil, descargar una
					copia de tu contenido desde la web y{" "}
					<Link
						to="/eliminar-cuenta"
						className="font-medium text-indigo-400 hover:underline"
					>
						eliminar tu cuenta
					</Link>{" "}
					cuando quieras. Para cualquier duda o solicitud sobre privacidad,
					escribe a <Correo />.
				</p>
			</Seccion>
			<Seccion titulo="Menores">
				<p>Cosmoflow no está dirigido a menores de 13 años.</p>
			</Seccion>
		</PaginaLegal>
	);
}
