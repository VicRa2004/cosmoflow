import type { TipoMiembro } from "../../domain/Miembro";

/** Invitar internos y clientes son permisos distintos: ninguno incluye al otro. */
export const permisoInvitar = (tipo: TipoMiembro) =>
	tipo === "cliente" ? "clientes:invitar" : "miembros:invitar";
