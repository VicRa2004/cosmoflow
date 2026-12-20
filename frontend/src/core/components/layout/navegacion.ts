import type { LinkProps } from "@tanstack/react-router";
import {
	AlarmClock,
	CalendarDays,
	CircleDot,
	ListTodo,
	type LucideIcon,
	ShieldCheck,
	StickyNote,
	Users,
} from "lucide-react";
import { cn } from "@/core/utils/cn";

export interface ItemNavegacion {
	to: NonNullable<LinkProps["to"]>;
	etiqueta: string;
	icono: LucideIcon;
	/** `recurso:accion` necesario para verlo; sin él lo ve cualquier usuario. */
	permiso?: string;
	/** Además del permiso, exige el rol ADMIN (vistas de administración global). */
	soloAdmin?: boolean;
}

export interface GrupoNavegacion {
	titulo: string;
	items: ItemNavegacion[];
}

export const NAVEGACION_PERSONAL: GrupoNavegacion = {
	titulo: "Personal",
	items: [
		{
			to: "/dashboard",
			etiqueta: "Pendientes",
			icono: CircleDot,
			permiso: "tareas:leer",
		},
		{
			to: "/tareas",
			etiqueta: "Tareas",
			icono: ListTodo,
			permiso: "tareas:leer",
		},
		{
			to: "/calendario",
			etiqueta: "Calendario",
			icono: CalendarDays,
			permiso: "tareas:leer",
		},
		{
			to: "/recordatorios",
			etiqueta: "Recordatorios",
			icono: AlarmClock,
			permiso: "recordatorios:leer",
		},
		{
			to: "/notas",
			etiqueta: "Notas",
			icono: StickyNote,
			permiso: "notas:leer",
		},
	],
};

export const NAVEGACION_ADMIN: GrupoNavegacion = {
	titulo: "Administración",
	items: [
		{
			to: "/usuarios",
			etiqueta: "Usuarios",
			icono: Users,
			permiso: "usuarios:leer",
			soloAdmin: true,
		},
		{
			to: "/roles",
			etiqueta: "Roles",
			icono: ShieldCheck,
			permiso: "roles:leer",
		},
	],
};

/** Menú lateral completo. Un módulo nuevo añade aquí su enlace; los grupos vacíos no se muestran. */
export const NAVEGACION: GrupoNavegacion[] = [
	NAVEGACION_PERSONAL,
	NAVEGACION_ADMIN,
];

/** Clases de un enlace del menú lateral (también los de organizaciones). */
export const claseEnlaceLateral = (colapsado: boolean) =>
	cn(
		"group flex h-8 items-center gap-2.5 rounded-md px-2 text-sm text-lateral-suave transition-colors hover:bg-lateral-elevada hover:text-lateral-tinta",
		"[&.active]:bg-lateral-elevada [&.active]:font-medium [&.active]:text-lateral-tinta",
		colapsado && "justify-center px-0",
	);
