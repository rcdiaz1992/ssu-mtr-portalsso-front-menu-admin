-- =============================================================================
-- Fix Asignación de roles (V2) — ejecutar en bds01 / sga_auth
-- Problema: seed cruzó por título las opciones 132 y 2282 en admin-m6 y admin-m13.
-- Además 2282 apuntaba a /rrhh#/asignaRol (ruta inexistente → vuelve a home/cubos).
-- =============================================================================

SET client_encoding TO 'UTF8';
BEGIN;

-- 132 (gestionRoles / sso_admin) solo en Gestión de Usuarios
DELETE FROM sga_auth.menu_group_item gi
USING sga_auth.menu_group g, sga_auth.menu_item mi
WHERE gi.group_id = g.id
  AND gi.menu_item_id = mi.id
  AND mi.legacy_menu_id = 132
  AND g.code <> 'admin-m6';

-- 2282 solo en Usuarios Externo
DELETE FROM sga_auth.menu_group_item gi
USING sga_auth.menu_group g, sga_auth.menu_item mi
WHERE gi.group_id = g.id
  AND gi.menu_item_id = mi.id
  AND mi.legacy_menu_id = 2282
  AND g.code <> 'admin-m13';

INSERT INTO sga_auth.menu_group_item (group_id, menu_item_id, sort_order, created_by)
SELECT g.id, mi.id, 1, 'FIX_ROLES_MENU'
FROM sga_auth.menu_group g
JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = 132
WHERE g.code = 'admin-m6'
ON CONFLICT (group_id, menu_item_id) DO UPDATE SET sort_order = 1;

INSERT INTO sga_auth.menu_group_item (group_id, menu_item_id, sort_order, created_by)
SELECT g.id, mi.id, 2, 'FIX_ROLES_MENU'
FROM sga_auth.menu_group g
JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = 2282
WHERE g.code = 'admin-m13'
ON CONFLICT (group_id, menu_item_id) DO UPDATE SET sort_order = 2;

-- Retarget 2282 → pantalla real SSO Admin (gestionRoles)
UPDATE sga_auth.menu_target mt
SET module_id = (SELECT id FROM sga_auth.modulos WHERE codigo = 'sso_admin' LIMIT 1),
    path = 'gestionRoles',
    updated_at = now(),
    updated_by = 'FIX_ASIGNAROL'
FROM sga_auth.menu_item mi
WHERE mt.menu_item_id = mi.id
  AND mi.legacy_menu_id = 2282;

UPDATE sga_auth.menu_item
SET title = 'Asignación de roles (SSO Admin)',
    updated_at = now(),
    updated_by = 'FIX_ROLES_MENU'
WHERE legacy_menu_id = 132;

UPDATE sga_auth.menu_item
SET title = 'Asignación de Roles (vía SSO Admin)',
    description = 'Retarget: /rrhh#/asignaRol no existe; usa gestionRoles de sso_admin',
    updated_at = now(),
    updated_by = 'FIX_ASIGNAROL'
WHERE legacy_menu_id = 2282;

-- Verificación
SELECT g.code, mi.legacy_menu_id, mi.title, mt.path, mod.codigo, mod.url
FROM sga_auth.menu_item mi
LEFT JOIN sga_auth.menu_target mt ON mt.menu_item_id = mi.id
LEFT JOIN sga_auth.modulos mod ON mod.id = mt.module_id
LEFT JOIN sga_auth.menu_group_item gi ON gi.menu_item_id = mi.id
LEFT JOIN sga_auth.menu_group g ON g.id = gi.group_id
WHERE mi.legacy_menu_id IN (132, 2282)
ORDER BY mi.legacy_menu_id, g.code;

COMMIT;
