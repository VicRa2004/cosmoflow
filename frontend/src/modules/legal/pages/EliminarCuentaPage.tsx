import { Correo, PaginaLegal, Seccion } from "../components/PaginaLegal";

/** URL pública de baja que pide Google Play. Refleja `PrismaDatosCuentaRepository.eliminar`. */
export function EliminarCuentaPage() {
	return (
		<PaginaLegal
			titulo="Eliminar tu cuenta de Cosmoflow"
			subtitulo="Cómo darte de baja y qué pasa con tus datos."
		>
			<Seccion titulo="Cómo eliminarla">
				<ul>
					<li>
						<strong>En la app Android:</strong> Perfil → Eliminar cuenta, y
						confirma con tu contraseña.
					</li>
					<li>
						<strong>En la web:</strong> inicia sesión, abre tu perfil y, en Tus
						datos, pulsa Eliminar cuenta y confirma con tu contraseña.
					</li>
					<li>
						<strong>Sin acceso a la cuenta:</strong> escribe a <Correo /> desde
						el correo con el que te registraste y la eliminamos en un plazo
						máximo de 30 días.
					</li>
				</ul>
				<p>
					Si eres el único administrador de una organización, primero nombra a
					otro administrador. Antes de eliminarla puedes descargar una copia de
					tu contenido desde tu perfil en la web.
				</p>
			</Seccion>
			<Seccion titulo="Qué se borra">
				<p>Al momento y sin vuelta atrás:</p>
				<ul>
					<li>
						Tus tareas, notas, carpetas, tags, plantillas e imágenes personales.
					</li>
					<li>
						Tu foto de perfil, fecha de nacimiento, sesiones, tokens,
						dispositivos de notificaciones, notificaciones, preferencias e
						integraciones.
					</li>
					<li>Tu pertenencia a organizaciones, equipos y proyectos.</li>
					<li>Tu nombre y tu correo, que queda libre para otra cuenta.</li>
				</ul>
				<p>
					Los archivos adjuntos a tus tareas y notas personales dejan de estar
					accesibles al momento y se borran del servidor en un máximo de 48
					horas.
				</p>
			</Seccion>
			<Seccion titulo="Qué se conserva">
				<p>
					Lo que creaste dentro de una organización (tareas, notas, comentarios
					y archivos compartidos) se queda para el resto de sus miembros, pero
					aparece como de «Usuario eliminado», sin tu nombre ni tu correo. Las
					copias de seguridad que aún contengan tus datos se borran solas en un
					máximo de 14 días.
				</p>
			</Seccion>
		</PaginaLegal>
	);
}
