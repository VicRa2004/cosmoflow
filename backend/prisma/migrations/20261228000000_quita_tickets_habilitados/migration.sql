-- Los tickets no se activan por proyecto: basta con el acceso del cliente.
ALTER TABLE "proyecto" DROP COLUMN "pry_tickets_habilitados";
