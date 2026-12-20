import { describe, expect, it } from "bun:test";
import { detectarTipoArtefacto, inferirPlataforma } from "./tipoArtefacto";

describe("tipoArtefacto", () => {
	it("valida .apk y .aab por firma ZIP PK\\x03\\x04", () => {
		const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
		expect(detectarTipoArtefacto("cosmoflow-1.0.0.apk", zip)).toEqual({
			tipo: "application/vnd.android.package-archive",
			ext: "apk",
		});
		expect(detectarTipoArtefacto("cosmoflow-1.0.0.aab", zip)).toEqual({
			tipo: "application/x-authorware-bin",
			ext: "aab",
		});
		expect(
			detectarTipoArtefacto("falso.apk", new Uint8Array([0x4d, 0x5a, 0x90])),
		).toBeNull();
	});

	it("valida binarios de escritorio (.exe, .AppImage, .tar.gz, .dmg)", () => {
		expect(
			detectarTipoArtefacto("setup.exe", new Uint8Array([0x4d, 0x5a, 0x00])),
		)?.toEqual({
			tipo: "application/vnd.microsoft.portable-executable",
			ext: "exe",
		});
		expect(
			detectarTipoArtefacto(
				"Cosmoflow-x86_64.AppImage",
				new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0x02]),
			),
		).toEqual({
			tipo: "application/x-executable",
			ext: "appimage",
		});
		expect(
			detectarTipoArtefacto(
				"bundle.tar.gz",
				new Uint8Array([0x1f, 0x8b, 0x08]),
			),
		).toEqual({
			tipo: "application/gzip",
			ext: "tar.gz",
		});

		const dmg = new Uint8Array(512);
		dmg.set([0x6b, 0x6f, 0x6c, 0x79], 0);
		expect(detectarTipoArtefacto("Cosmoflow.dmg", dmg)).toEqual({
			tipo: "application/x-apple-diskimage",
			ext: "dmg",
		});
	});

	it("valida imágenes, SVG y textos", () => {
		const png = new Uint8Array([
			0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
		]);
		expect(detectarTipoArtefacto("captura.png", png)).toEqual({
			tipo: "image/png",
			ext: "png",
		});
		const svg = new TextEncoder().encode(
			'<svg xmlns="http://www.w3.org/2000/svg"></svg>',
		);
		expect(detectarTipoArtefacto("logo.svg", svg)).toEqual({
			tipo: "image/svg+xml",
			ext: "svg",
		});
		const noSvg = new TextEncoder().encode(
			"<html><script>alert(1)</script></html>",
		);
		expect(detectarTipoArtefacto("trampa.svg", noSvg)).toBeNull();
	});

	it("rechaza archivos vacíos o extensiones no permitidas", () => {
		expect(detectarTipoArtefacto("vacio.apk", new Uint8Array())).toBeNull();
		expect(
			detectarTipoArtefacto("script.sh", new TextEncoder().encode("#!/bin/sh")),
		).toBeNull();
	});

	it("infiere la plataforma correctamente", () => {
		expect(inferirPlataforma("app.aab")).toBe("android");
		expect(inferirPlataforma("app.ipa")).toBe("ios");
		expect(inferirPlataforma("app.exe")).toBe("windows");
		expect(inferirPlataforma("Cosmoflow.AppImage")).toBe("linux");
		expect(inferirPlataforma("Cosmoflow.dmg")).toBe("macos");
		expect(inferirPlataforma("captura-1.png")).toBe("recursos");
		expect(inferirPlataforma("bundle.zip")).toBe("otro");
	});
});
