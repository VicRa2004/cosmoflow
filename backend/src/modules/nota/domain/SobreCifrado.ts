/**
 * Contenido cifrado en el cliente (ADR 0008). El servidor lo guarda sin poder
 * abrirlo: solo comprueba su forma. Binarios en base64.
 */
export interface SobreCifrado {
	v: 1;
	alg: "A256GCM";
	kdf: { alg: "argon2id"; m: number; t: number; p: number; salt: string };
	nonce: string;
	datos: string;
}
