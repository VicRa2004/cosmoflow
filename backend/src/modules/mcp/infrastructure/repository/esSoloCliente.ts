import { prisma } from "@/core/config/prisma";

/**
 * Un usuario cuenta como «solo cliente» cuando pertenece únicamente como cliente de
 * soporte (ADR 0009) a alguna organización viva y no tiene membresías internas.
 * Así MCP oculta herramientas internas sin afectar a quien es interno en otra organización.
 */
export async function esSoloCliente(usuarioId: number): Promise<boolean> {
	const membresias = await prisma.miembroOrganizacion.findMany({
		where: { usuarioId, organizacion: { deletedAt: null } },
		select: { tipo: true },
	});
	return (
		membresias.some((m) => m.tipo === "cliente") &&
		!membresias.some((m) => m.tipo === "interno")
	);
}
