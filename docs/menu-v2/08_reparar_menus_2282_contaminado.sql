-- =============================================================================
-- Reparar menus.id #2282 contaminado por pruebas del menu-admin
-- Sintoma V1: bajo "Usuarios Externo" aparece "cubo prueba" con texto Retarget
-- Causa: dual-write pisó titulo/descripcion/url de un menú histórico (#2282)
-- =============================================================================

SET client_encoding TO 'UTF8';
BEGIN;

-- 1) Restaurar fila V1 histórica #2282 (Asignación de roles / Usuarios Externo)
UPDATE sga_auth.menus
SET titulo = 'Asignación de Roles (vía SSO Admin)',
    descripcion = 'Retarget: /rrhh#/asignaRol no existe en el front RRHH; usa gestionRoles de sso_admin',
    url = COALESCE(
      NULLIF((SELECT mt.path FROM sga_auth.menu_item mi
              JOIN sga_auth.menu_target mt ON mt.menu_item_id = mi.id
              WHERE mi.legacy_menu_id = 2282 LIMIT 1), ''),
      'gestionRoles'
    ),
    version = COALESCE(version, 0) + 1
WHERE id = 2282;

-- 2) Restaurar opción V2 que aún apunta a #2282 (no la de prueba menu-admin)
UPDATE sga_auth.menu_item mi
SET title = 'Asignación de Roles (vía SSO Admin)',
    description = 'Retarget: /rrhh#/asignaRol no existe; usa gestionRoles de sso_admin',
    updated_at = now(),
    updated_by = 'FIX_2282_CONTAMINADO'
FROM sga_auth.menu_target mt
WHERE mi.id = mt.menu_item_id
  AND mi.legacy_menu_id = 2282
  AND COALESCE(mt.path, '') IN ('gestionRoles', 'asignaRol')
  AND COALESCE(mi.title, '') ILIKE '%cubo prueba%';

-- 3) Verificación
SELECT m.id, m.titulo, m.descripcion, m.url, m.created_by
FROM sga_auth.menus m
WHERE m.id = 2282;

SELECT mi.id, mi.title, mi.description, mi.legacy_menu_id, mt.path, mod.codigo
FROM sga_auth.menu_item mi
LEFT JOIN sga_auth.menu_target mt ON mt.menu_item_id = mi.id
LEFT JOIN sga_auth.modulos mod ON mod.id = mt.module_id
WHERE mi.legacy_menu_id IN (2282, 2342)
   OR mi.title ILIKE '%cubo prueba%'
ORDER BY mi.legacy_menu_id NULLS LAST, mi.id;

COMMIT;
