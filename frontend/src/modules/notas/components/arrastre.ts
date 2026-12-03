import type { DragEvent } from "react";

/** Lo que se arrastra: una nota o una carpeta. */
export interface Arrastrado {
	tipo: "nota" | "carpeta";
	id: number;
}

export const TIPO_ARRASTRE = "application/x-cosmoflow";

export const resaltada = "bg-indigo-950/40 ring-1 ring-indigo-500";

export const arrastrar = (arrastrado: Arrastrado) => (e: DragEvent) => {
	e.dataTransfer.setData(TIPO_ARRASTRE, JSON.stringify(arrastrado));
	e.dataTransfer.effectAllowed = "move";
};

export interface PropsSoltable {
	onDragOver?: (e: DragEvent) => void;
	onDragLeave?: () => void;
	onDrop?: (e: DragEvent) => void;
}
