# 0008 — Notas cifradas con contraseña en el navegador

## Contexto

Algunas notas personales guardan cosas que ni quien administra el servidor o la base de datos debería poder leer.

## Decisión

- El navegador cifra con AES-256-GCM (Web Crypto) y una clave derivada con Argon2id (`hash-wasm`). La contraseña y el texto en claro no llegan al servidor.
- Se guarda un sobre JSON en `nota.not_sobre`, con `contenido = ""`:
  `{ v: 1, alg: "A256GCM", kdf: { alg: "argon2id", m, t, p, salt }, nonce, datos }` (binarios en base64).
- Por defecto `m=65536` KiB, `t=3`, `p=1`, salt de 16 bytes y un nonce de 12 bytes nuevo en cada guardado. Los parámetros viajan en el sobre para poder subirlos después; web y API les ponen topes.
- Autenticado como AAD, en este orden: `JSON.stringify([v, alg, kdf.alg, kdf.m, kdf.t, kdf.p, kdf.salt, nonce])`. Cambiarlo exige `v: 2`.
- La contraseña se normaliza a NFC y tiene un mínimo de 10 caracteres.
- Solo notas personales. Cifrar borra las versiones en claro y una cifrada no guarda historial. Mandar contenido en claro sin `sobre: null` responde 409.
- El servidor no puede saber qué imágenes enlaza una nota cifrada: la limpieza de huérfanas no borra ninguna de quien tenga una (también en la papelera). Ocupan espacio, pero no se pierden.

## Lo que NO protege

- Un servidor comprometido o malicioso puede servir JavaScript que capture la contraseña.
- El título, los tags, la carpeta, el color, las fechas y el tamaño aproximado del texto.
- Los archivos adjuntos e imágenes subidas a la nota.
- La copia sin conexión que el móvil o el escritorio guardaran antes de cifrar, hasta que vuelvan a sincronizar.
- Las copias de seguridad y la auditoría de accesos anteriores al cifrado (las copias pueden conservar el texto antiguo).
- Un equipo comprometido, o la nota abierta en pantalla.
- Alguien con la sesión puede borrar la nota o sustituir el sobre; no leerlo sin la contraseña (sí probar contraseñas por su cuenta).

Si se pierde la contraseña, la nota no se puede recuperar. En móvil y escritorio aparece vacía: no se descifra allí.
