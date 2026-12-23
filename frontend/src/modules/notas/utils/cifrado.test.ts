import { describe, expect, it } from "vitest";
import {
	abrir,
	cifrar,
	datosAutenticados,
	derivarLlave,
	nuevoKdf,
} from "./cifrado";

const CLAVE = "contraseña-larga";
// Parámetros mínimos para que las pruebas no tarden.
const rapida = () => derivarLlave(CLAVE, { ...nuevoKdf(), m: 8192, t: 1 });

describe("cifrado de notas", () => {
	it("ida y vuelta, con la contraseña normalizada a NFC", async () => {
		const sobre = await cifrar("# Secreto 🔐", await rapida());
		expect(sobre.datos).not.toContain("Secreto");
		const { texto } = await abrir(sobre, CLAVE.normalize("NFD"));
		expect(texto).toBe("# Secreto 🔐");
	});

	it("usa por defecto Argon2id con 64 MiB, 3 pasadas y salt de 16 bytes", async () => {
		const sobre = await cifrar("x", await derivarLlave(CLAVE));
		expect(sobre.kdf).toMatchObject({ m: 65_536, t: 3, p: 1 });
		expect(atob(sobre.kdf.salt)).toHaveLength(16);
		expect((await abrir(sobre, CLAVE)).texto).toBe("x");
	});

	it("genera un nonce de 12 bytes nuevo en cada guardado", async () => {
		const llave = await rapida();
		const [a, b] = [await cifrar("x", llave), await cifrar("x", llave)];
		expect(atob(a.nonce)).toHaveLength(12);
		expect(a.nonce).not.toBe(b.nonce);
		expect(a.datos).not.toBe(b.datos);
	});

	it("serializa los datos autenticados con un orden fijo", () => {
		const aad = datosAutenticados({
			nonce: "n",
			kdf: { salt: "s", p: 1, t: 3, m: 9000, alg: "argon2id" },
			alg: "A256GCM",
			v: 1,
		});
		expect(new TextDecoder().decode(aad)).toBe(
			'[1,"A256GCM","argon2id",9000,3,1,"s","n"]',
		);
	});

	it("da el mismo error con la contraseña mal, los datos alterados o el sobre fuera de rango", async () => {
		const sobre = await cifrar("x", await rapida());
		const otro = await cifrar("x", await rapida());
		const malos = [
			[sobre, "contraseña-mala"],
			[{ ...sobre, kdf: { ...sobre.kdf, t: 2 } }, CLAVE],
			[{ ...sobre, nonce: otro.nonce }, CLAVE],
			[{ ...sobre, datos: otro.datos }, CLAVE],
			[{ ...sobre, kdf: { ...sobre.kdf, m: 4_000_000 } }, CLAVE],
			[{ ...sobre, kdf: { ...sobre.kdf, t: 1000 } }, CLAVE],
			[{ ...sobre, kdf: { ...sobre.kdf, p: 64 } }, CLAVE],
			[{ ...sobre, v: 2 }, CLAVE],
		] as const;
		for (const [malo, clave] of malos) {
			await expect(abrir(malo, clave)).rejects.toThrow(
				"La contraseña no es correcta o la nota está dañada",
			);
		}
	});
});
