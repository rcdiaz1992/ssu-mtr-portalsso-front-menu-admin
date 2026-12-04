-- =============================================================================
-- Replicar funcionalidad V1 + V2 (estructura + permisos de visualización)
-- Ambiente: bds01 / esquema sga_auth
-- =============================================================================
-- Este script concentra:
--  1) Alta/edición de cubo V2
--  2) Vincular opciones a grupos
--  3) Asignar roles a opciones
--  4) Verificar visibilidad por usuario
--
-- Reemplazar valores demo_* y nombres de rol/usuario antes de ejecutar.
-- =============================================================================

SET client_encoding TO 'UTF8';
BEGIN;

-- -----------------------------------------------------------------------------
-- A) Estructura V2: cubo -> grupo -> opcion
-- -----------------------------------------------------------------------------

-- A1. Crear cubo (menu_family)
INSERT INTO sga_auth.menu_family (
  code, name, description, icon, color, sort_order, enabled, created_by
)
VALUES (
  'demo_ingreso', 'Importacion', 'Cubo demo para pruebas V2', 'file-input', '#1f6fb2', 50, true, 'MANUAL'
)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon = EXCLUDED.icon,
  color = EXCLUDED.color,
  updated_at = now(),
  updated_by = 'MANUAL';

-- A2. Crear grupo (menu_group)
INSERT INTO sga_auth.menu_group (
  family_id, code, name, icon, sort_order, enabled, created_by
)
SELECT f.id, 'demo_ingreso-m0', 'Principal', 'folder', 10, true, 'MANUAL'
FROM sga_auth.menu_family f
WHERE f.code = 'demo_ingreso'
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  icon = EXCLUDED.icon,
  updated_at = now(),
  updated_by = 'MANUAL';

-- A3. Enlazar opción existente por legacy_menu_id (menu_group_item)
-- Cambiar legacy_menu_id según la opción que quieras ubicar.
INSERT INTO sga_auth.menu_group_item (group_id, menu_item_id, sort_order, created_by)
SELECT g.id, mi.id, 10, 'MANUAL'
FROM sga_auth.menu_group g
JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = 132
WHERE g.code = 'demo_ingreso-m0'
ON CONFLICT (group_id, menu_item_id) DO UPDATE
SET sort_order = EXCLUDED.sort_order;

-- A4. (Opcional) Cambiar target de navegación de la opción
-- open_mode:
--  - LEGACY_SSO  : usa module_id + path
--  - PORTAL_ROUTE: usa portal_route (por ejemplo /portal/menu-admin)
INSERT INTO sga_auth.menu_target (
  menu_item_id, module_id, path, open_mode, portal_route, created_by
)
SELECT mi.id, m.id, 'gestionRoles', 'LEGACY_SSO', NULL, 'MANUAL'
FROM sga_auth.menu_item mi
JOIN sga_auth.modulos m ON m.codigo = 'sso_admin'
WHERE mi.legacy_menu_id = 132
ON CONFLICT (menu_item_id) DO UPDATE SET
  module_id = EXCLUDED.module_id,
  path = EXCLUDED.path,
  open_mode = EXCLUDED.open_mode,
  portal_route = EXCLUDED.portal_route,
  updated_at = now(),
  updated_by = 'MANUAL';

-- -----------------------------------------------------------------------------
-- B) Permisos: rol <-> opcion (role_menu_item)
-- -----------------------------------------------------------------------------

-- B1. Hacer visible la opción al rol indicado
INSERT INTO sga_auth.role_menu_item (role_id, menu_item_id, created_by)
SELECT r.id, mi.id, 'MANUAL'
FROM sga_auth.roles r
JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = 132
WHERE r.nombre_role = 'OCE_SOPORTE'
  AND COALESCE(r.disabled, false) = false
ON CONFLICT (role_id, menu_item_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- C) Usuario final: usuario <-> rol (usuario_role)
-- -----------------------------------------------------------------------------
-- Este paso también puede hacerse desde gestionRoles (UI SSO Admin).
-- Ajustar campos de usuario según datos reales del ambiente.
INSERT INTO sga_auth.usuario_role (usuario_id, role_id)
SELECT u.id, r.id
FROM sga_auth.usuarios u
JOIN sga_auth.roles r ON r.nombre_role = 'OCE_SOPORTE'
WHERE u.usuario = 'USUARIO_DE_PRUEBA'
  AND NOT EXISTS (
    SELECT 1
    FROM sga_auth.usuario_role ur
    WHERE ur.usuario_id = u.id
      AND ur.role_id = r.id
  );

-- -----------------------------------------------------------------------------
-- D) Verificaciones
-- -----------------------------------------------------------------------------

-- D1. Árbol V2 (cubo/grupo/opciones) + target
SELECT
  f.code AS family_code,
  f.name AS family_name,
  g.code AS group_code,
  g.name AS group_name,
  gi.sort_order,
  mi.id AS menu_item_id,
  mi.title,
  mt.open_mode,
  mt.portal_route,
  mod.codigo AS module_code,
  mt.path
FROM sga_auth.menu_family f
JOIN sga_auth.menu_group g ON g.family_id = f.id
JOIN sga_auth.menu_group_item gi ON gi.group_id = g.id
JOIN sga_auth.menu_item mi ON mi.id = gi.menu_item_id
LEFT JOIN sga_auth.menu_target mt ON mt.menu_item_id = mi.id
LEFT JOIN sga_auth.modulos mod ON mod.id = mt.module_id
WHERE f.code = 'demo_ingreso'
ORDER BY g.sort_order, gi.sort_order, mi.title;

-- D2. Matriz opción-rol
SELECT mi.id, mi.title, r.nombre_role
FROM sga_auth.role_menu_item rmi
JOIN sga_auth.menu_item mi ON mi.id = rmi.menu_item_id
JOIN sga_auth.roles r ON r.id = rmi.role_id
WHERE mi.legacy_menu_id = 132
ORDER BY r.nombre_role;

-- D3. ¿El usuario tiene el rol y por tanto debería ver la opción?
SELECT u.usuario, r.nombre_role, mi.title
FROM sga_auth.usuarios u
JOIN sga_auth.usuario_role ur ON ur.usuario_id = u.id
JOIN sga_auth.roles r ON r.id = ur.role_id
JOIN sga_auth.role_menu_item rmi ON rmi.role_id = r.id
JOIN sga_auth.menu_item mi ON mi.id = rmi.menu_item_id
WHERE u.usuario = 'USUARIO_DE_PRUEBA'
  AND mi.legacy_menu_id = 132;

COMMIT;
