import { join } from "node:path";
import type { SkillCatalog } from "@modelcontextprotocol/server/ext/skills";
import { loadSkills } from "@modelcontextprotocol/server/ext/skills/node";

/**
 * Extensión Skills de MCP (SEP-2640): los `SKILL.md` de `skills/` se sirven como
 * `skill://cosmoflow/<skill>/…`. Se leen una vez al arrancar; van dentro del backend,
 * así que el contenedor los lleva sin pasos extra.
 */
export const skills: SkillCatalog = await loadSkills(
	join(import.meta.dir, "skills"),
	{
		prefix: "cosmoflow",
		strict: true,
	},
);
