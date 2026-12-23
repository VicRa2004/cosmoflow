-- El rol USUARIO lo recibe cualquiera que se registre: con `usuarios:leer` podía ver
-- el nombre y el email de todos.
DELETE FROM "rol_permiso"
USING "rol", "permiso"
WHERE "rolper_fkrol" = "rol_id"
  AND "rolper_fkpermiso" = "per_id"
  AND "rol_nombre" = 'USUARIO'
  AND "per_recurso" = 'usuarios'
  AND "per_accion" = 'leer';
