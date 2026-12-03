import { Link } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import type { EnlacesEntrantesDto } from "../api/notasApi";

/** Backlinks: las notas que enlazan a esta con `[[…]]`. */
export function EnlacesEntrantes({
	enlaces,
}: {
	enlaces: EnlacesEntrantesDto;
}) {
	return (
		<section aria-labelledby="enlaces-entrantes" className="space-y-2">
			<h2
				id="enlaces-entrantes"
				className="text-xs font-medium tracking-wide text-tinta-tenue uppercase"
			>
				Enlazada desde ({enlaces.length})
			</h2>
			<ul className="space-y-1">
				{enlaces.map((nota) => (
					<li key={nota.id}>
						<Link
							to="/notas/$id"
							params={{ id: String(nota.id) }}
							className="inline-flex items-center gap-2 rounded-md px-1.5 py-0.5 text-sm text-tinta-suave hover:bg-elevada hover:text-tinta"
						>
							<FileText className="h-4 w-4 text-tinta-tenue" />
							{nota.titulo}
						</Link>
					</li>
				))}
			</ul>
		</section>
	);
}
