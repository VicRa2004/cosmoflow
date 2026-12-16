import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { getErrorMessage } from "@/core/api/client";
import { organizacionesKeys } from "@/modules/organizaciones/hooks/useOrganizacionesQuery";
import {
	type ActualizarReleaseInput,
	type AmbitoProyectoReleases,
	type CrearReleaseInput,
	type EstadoRelease,
	type PlataformaArtefacto,
	releasesApi,
} from "../api/releasesApi";

const onError = (error: unknown) => toast.error(getErrorMessage(error));

const releasesKey = ({ organizacionId, proyectoId }: AmbitoProyectoReleases) =>
	[
		...organizacionesKeys.detalle(organizacionId),
		"proyectos",
		proyectoId,
		"releases",
	] as const;

export function useReleasesQuery(
	ambito: AmbitoProyectoReleases,
	estado?: EstadoRelease,
) {
	return useQuery({
		queryKey: [...releasesKey(ambito), { estado }],
		queryFn: () => releasesApi.obtenerTodos(ambito, estado),
	});
}

export function useGestionReleases(ambito: AmbitoProyectoReleases) {
	const queryClient = useQueryClient();
	const refrescar = () =>
		queryClient.invalidateQueries({ queryKey: releasesKey(ambito) });

	return {
		crear: useMutation({
			mutationFn: (datos: CrearReleaseInput) =>
				releasesApi.crear(ambito, datos),
			onSuccess: () => {
				toast.success("Release creado");
				return refrescar();
			},
			onError,
		}),
		actualizar: useMutation({
			mutationFn: ({
				id,
				datos,
			}: {
				id: number;
				datos: ActualizarReleaseInput;
			}) => releasesApi.actualizar(ambito, id, datos),
			onSuccess: () => {
				toast.success("Release actualizado");
				return refrescar();
			},
			onError,
		}),
		eliminar: useMutation({
			mutationFn: (id: number) => releasesApi.eliminar(ambito, id),
			onSuccess: () => {
				toast.success("Release eliminado");
				return refrescar();
			},
			onError,
		}),
	};
}

export function useSubirArtefactosMutation(
	ambito: AmbitoProyectoReleases,
	releaseId: number,
) {
	const queryClient = useQueryClient();
	const [progreso, setProgreso] = useState<{
		nombre: string;
		fraccion: number;
	}>();

	const mutacion = useMutation({
		mutationFn: async ({
			archivos,
			plataforma,
		}: {
			archivos: File[];
			plataforma?: PlataformaArtefacto;
		}) => {
			for (const archivo of archivos) {
				setProgreso({ nombre: archivo.name, fraccion: 0 });
				await releasesApi.subirArtefacto(
					ambito,
					releaseId,
					archivo,
					plataforma,
					(fraccion) => setProgreso({ nombre: archivo.name, fraccion }),
				);
			}
		},
		onSuccess: (_data, vars) => {
			toast.success(
				vars.archivos.length === 1
					? "Artefacto subido"
					: `${vars.archivos.length} artefactos subidos`,
			);
			return queryClient.invalidateQueries({ queryKey: releasesKey(ambito) });
		},
		onError,
		onSettled: () => setProgreso(undefined),
	});

	return { ...mutacion, progreso };
}

export function useEliminarArtefactoMutation(
	ambito: AmbitoProyectoReleases,
	releaseId: number,
) {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (artefactoId: number) =>
			releasesApi.eliminarArtefacto(ambito, releaseId, artefactoId),
		onSuccess: () => {
			toast.success("Artefacto eliminado");
			return queryClient.invalidateQueries({ queryKey: releasesKey(ambito) });
		},
		onError,
	});
}
