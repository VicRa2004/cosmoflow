/**
 * Cifrado de notas en el navegador (ADR 0008): Argon2id → AES-256-GCM. La contraseña
 * y el texto no salen de aquí; al servidor solo va el sobre.
 */
import { argon2id } from "hash-wasm";
import { z } from "zod";

export const MIN_CONTRASENA = 10;
const MENSAJE_ERROR = "La contraseña no es correcta o la nota está dañada";

const base64 = z.base64();
// Los topes impiden que un sobre manipulado deje colgado el navegador.
const sobreSchema = z.strictObject({
	v: z.literal(1),
	alg: z.literal("A256GCM"),
	kdf: z.strictObject({
		alg: z.literal("argon2id"),
		m: z.number().int().min(8192).max(262_144),
		t: z.number().int().min(1).max(10),
		p: z.number().int().min(1).max(4),
		salt: base64.length(24),
	}),
	nonce: base64.length(16),
	datos: base64.min(24).max(500_000),
});

export type Sobre = z.infer<typeof sobreSchema>;

/** Clave derivada, para no pedir la contraseña en cada guardado. Solo en memoria. */
export interface Llave {
	clave: CryptoKey;
	kdf: Sobre["kdf"];
}

const aBase64 = (bytes: Uint8Array) => {
	let binario = "";
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binario);
};
const deBase64 = (texto: string) =>
	Uint8Array.from(atob(texto), (c) => c.charCodeAt(0));
const aleatorio = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export const nuevoKdf = (): Sobre["kdf"] => ({
	alg: "argon2id",
	m: 65_536,
	t: 3,
	p: 1,
	salt: aBase64(aleatorio(16)),
});

/** Todo lo que no es `datos`, autenticado con un orden fijo: cambiarlo rompe las notas guardadas. */
export const datosAutenticados = ({
	v,
	alg,
	kdf,
	nonce,
}: Omit<Sobre, "datos">) =>
	new TextEncoder().encode(
		JSON.stringify([v, alg, kdf.alg, kdf.m, kdf.t, kdf.p, kdf.salt, nonce]),
	);

export async function derivarLlave(
	contrasena: string,
	kdf: Sobre["kdf"] = nuevoKdf(),
): Promise<Llave> {
	// shortcut: Argon2 bloquea el hilo ~1 s; esta pausa deja pintar la carga. A un Worker si molesta.
	await new Promise((r) => setTimeout(r, 30));
	const bytes = await argon2id({
		password: contrasena.normalize("NFC"),
		salt: deBase64(kdf.salt),
		memorySize: kdf.m,
		iterations: kdf.t,
		parallelism: kdf.p,
		hashLength: 32,
		outputType: "binary",
	});
	const clave = await crypto.subtle.importKey(
		"raw",
		new Uint8Array(bytes),
		"AES-GCM",
		false,
		["encrypt", "decrypt"],
	);
	return { clave, kdf };
}

export async function cifrar(
	texto: string,
	{ clave, kdf }: Llave,
): Promise<Sobre> {
	// Nonce nuevo en cada guardado: repetirlo con la misma clave rompe GCM.
	const iv = aleatorio(12);
	const cabecera = {
		v: 1,
		alg: "A256GCM",
		kdf,
		nonce: aBase64(iv),
	} as const;
	const datos = await crypto.subtle.encrypt(
		{ name: "AES-GCM", iv, additionalData: datosAutenticados(cabecera) },
		clave,
		new TextEncoder().encode(texto),
	);
	return { ...cabecera, datos: aBase64(new Uint8Array(datos)) };
}

/** Falla igual con la contraseña mal que con el sobre alterado. */
export async function abrir(
	sobre: unknown,
	contrasena: string,
): Promise<{ texto: string; llave: Llave }> {
	try {
		const valido = sobreSchema.parse(sobre);
		const llave = await derivarLlave(contrasena, valido.kdf);
		const texto = await crypto.subtle.decrypt(
			{
				name: "AES-GCM",
				iv: deBase64(valido.nonce),
				additionalData: datosAutenticados(valido),
			},
			llave.clave,
			deBase64(valido.datos),
		);
		return { texto: new TextDecoder().decode(texto), llave };
	} catch {
		throw new Error(MENSAJE_ERROR);
	}
}
