import { expect, mock, test } from "bun:test";
import { CanalCambiosMemoria } from "./CanalCambiosMemoria";

test("dar de baja dos veces una conexión vieja no desconecta a la nueva", () => {
	const canal = new CanalCambiosMemoria();
	const bajaVieja = canal.conectar(1, () => {});
	bajaVieja();
	const nueva = mock();
	const bajaNueva = canal.conectar(1, nueva);
	bajaVieja();

	canal.enviar([1], { recurso: "notas" });
	expect(nueva).toHaveBeenCalledTimes(1);

	bajaNueva();
	canal.enviar([1], { recurso: "notas" });
	expect(nueva).toHaveBeenCalledTimes(1);
});
