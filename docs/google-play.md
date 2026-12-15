# Publicar la app Android en Google Play

Cómo se publica `mobile/` en Google Play con una **cuenta de desarrollador personal**. Requisitos comprobados en noviembre de 2026; revisar los enlaces antes de cada paso porque Google los cambia.

## Requisitos vigentes

| Requisito | Valor | Fuente |
|---|---|---|
| Formato | Android App Bundle (`.aab`); el APK sigue sirviendo para descarga directa | Play Console |
| Nivel de API | `targetSdk` 36 (Android 16) para apps nuevas y actualizaciones | [Target API level requirements](https://support.google.com/googleplay/android-developer/answer/11926878) |
| Cuenta personal | Prueba cerrada con **12 testers** suscritos **14 días seguidos** antes de pedir producción | [App testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465) |
| Política de privacidad | URL pública | `https://cosmoflow.saasil.mx/privacidad` |
| Eliminar la cuenta | Dentro de la app y desde una URL pública | App: Perfil → Eliminar cuenta · `https://cosmoflow.saasil.mx/eliminar-cuenta` |

Sobre los testers: un tester que sale y vuelve a entrar reinicia sus 14 días. Conviene reclutar más de 12 por si alguno se da de baja.

## Lo que ya está en el repo

- **`applicationId`:** `com.cosmoflow.cosmoflow_mobile`. Es el que está registrado en Firebase (`android/app/google-services.json`) y **no se puede cambiar** una vez publicada.
- **`targetSdk` / `minSdk`:** los de Flutter 3.50 (36 / 24), ya en el nivel que pide Play.
- **Permisos:** solo `INTERNET`, `POST_NOTIFICATIONS` y `RECEIVE_BOOT_COMPLETED` (recordatorios).
- **API:** la build de release apunta a `https://cosmoflow.saasil.mx/api` (`lib/core/config/entorno.dart`).
- **Firma:** `android/app/build.gradle.kts` firma con `android/key.properties` si existe. El CI lo crea a partir de los secrets `ANDROID_KEYSTORE_BASE64` y `ANDROID_KEYSTORE_PASSWORD` (alias `cosmoflow`). Esa misma clave es la **clave de subida** para Play.
- **Versiones:** `versionName` sale de `pnpm version:bump`. `versionCode` es el número de ejecución del workflow, que siempre crece, como exige Play.
- **Símbolos nativos:** el `.aab` incluye la tabla de símbolos del código nativo (`ndk.debugSymbolLevel = "SYMBOL_TABLE"` en `build.gradle.kts`), así Play no avisa de que faltan y simboliza los fallos nativos en Android vitals.
- **Login con Google:** va por el navegador y vuelve con `cosmoflow://login-callback`, así que no depende de la huella SHA de la clave de firma. Que Play firme con su propia clave (Play App Signing) no lo rompe. Firebase Cloud Messaging tampoco necesita la huella.
- **CI:** el workflow `APK Android` (tag `vX.Y.Z` o lanzado a mano) deja el APK y además el artefacto `cosmoflow-X.Y.Z-aab` para subir a Play.

## Pasos en la consola (manuales)

1. **Cuenta:** registrarse en [Play Console](https://play.google.com/console) como cuenta personal, pagar la cuota única y verificar la identidad.
2. **Crear la app:** nombre «Cosmoflow», idioma por defecto español, app gratuita.
3. **Play App Signing:** activarlo (es el valor por defecto en apps nuevas). Google guarda la clave de firma de la app y nosotros firmamos con la de subida, la del CI. Guardar el keystore y su contraseña en el gestor de secretos además de en GitHub: sin ellos no se pueden subir actualizaciones, aunque con Play App Signing la clave de subida se puede restablecer a través del soporte de Google.
4. **Ficha:** descripción corta (máx. 80 caracteres) y larga, icono de 512 × 512 px, gráfico destacado de 1024 × 500 px, al menos 2 capturas de teléfono, categoría «Productividad» y correo de contacto.
5. **Contenido de la app:**
   - Política de privacidad: `https://cosmoflow.saasil.mx/privacidad`.
   - Acceso a la app: hace falta iniciar sesión, así que se da a Google una cuenta de prueba con datos de ejemplo (crearla aparte, no usar una real).
   - Anuncios: no tiene.
   - Clasificación de contenido: cuestionario (herramienta de productividad, sin contenido sensible).
   - Público objetivo: mayores de 13 años.
   - **Seguridad de los datos:** ver la tabla siguiente.
6. **Prueba interna:** subir el `.aab` del CI y añadir al equipo como testers.
7. **Prueba cerrada:** lista de 12 testers o más (por correo o grupo de Google), que se suscriban desde el enlace de la prueba y mantengan la app instalada 14 días seguidos.
8. **Producción:** pedir acceso desde el panel cuando se cumplan los 14 días, responder el cuestionario sobre la prueba y lanzar de forma escalonada (p. ej. 20 % → 100 %).

### Textos de la ficha

**Nombre:** Cosmoflow

**Descripción corta** (máx. 80 caracteres):

> Tareas, notas y proyectos de tu equipo, organizados en un solo lugar.

**Descripción completa** (máx. 4000 caracteres):

> Cosmoflow reúne tus tareas, tus notas y el trabajo de tu equipo en una sola app.
>
> **Tareas**
> • Pendientes ordenados por vencimiento y prioridad, con subtareas, tags y colores.
> • Tareas personales o de tu organización, equipo o proyecto, con responsables.
> • Flujo de revisión: entrega una tarea y quien la revisa la aprueba o la devuelve.
> • Dependencias entre tareas y tareas recurrentes (diarias, semanales o mensuales).
> • Calendario con todo lo que vence.
>
> **Notas**
> • Notas en Markdown con imágenes, organizadas en carpetas y con tags.
> • Notas personales o compartidas con tu proyecto.
>
> **Trabajo en equipo**
> • Organizaciones, equipos y proyectos con permisos por rol.
> • Comentarios con menciones.
> • Notificaciones push cuando te asignan una tarea, te mencionan o algo cambia.
>
> **Siempre a mano**
> • Recordatorios en el dispositivo.
> • Sigue creando tareas y notas sin conexión: se envían al recuperarla.
> • La misma cuenta en la web, el escritorio y el móvil.
>
> Tus datos viajan cifrados y puedes eliminar tu cuenta cuando quieras desde la app.

Antes de pegarlo, comprobar que cada función sigue en la app de esa versión.

**Gráficos:**
- Icono 512 × 512 px: `frontend/public/icono-512.png` (el mismo de la PWA).
- Gráfico destacado 1024 × 500 px y capturas de teléfono: pendientes (hay que crearlos).

### Seguridad de los datos

Respuestas según lo que hace el código (resumen de `/privacidad`):

| Dato | ¿Se recoge? | Uso | Opcional |
|---|---|---|---|
| Nombre, correo | Sí | Gestión de la cuenta, funciones de la app | No |
| Fotos (avatar, imágenes en notas) | Sí | Funciones de la app | Sí |
| Archivos y documentos (adjuntos de tareas y notas) | Sí | Funciones de la app | Sí |
| Contenido del usuario (tareas, notas, comentarios) | Sí | Funciones de la app | No |
| Registros de fallos | No: la app Android no envía informes (solo la web, a GlitchTip) | — | — |
| ID de dispositivo para push (FCM) | Sí | Notificaciones | Sí |
| Ubicación, contactos, pagos, analítica, publicidad | No | — | — |

- Cifrado en tránsito: sí (HTTPS).
- El usuario puede pedir que se eliminen sus datos: sí, desde la app y desde `/eliminar-cuenta`.
- Se comparten con terceros: no se venden. Los proveedores que procesan datos por cuenta nuestra (alojamiento, Firebase, correo) no cuentan como «compartir» según Google.
- Si se añade monitoreo de errores a la app (Sentry/GlitchTip), actualizar esta tabla, el formulario en la consola y `/privacidad`.

## Después

- Añadir el enlace de Play Store a `/descargar` cuando la app esté en producción.
- Opcional: subir el `.aab` automáticamente desde el CI (API de Google Play Developer o Fastlane `supply`) con una cuenta de servicio.
