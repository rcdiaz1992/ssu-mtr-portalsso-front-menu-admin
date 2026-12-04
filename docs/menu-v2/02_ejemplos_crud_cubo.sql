-- =============================================================================
-- Ejemplos CRUD menú V2 (NO ejecutar tal cual en prod sin revisar codes/roles)
-- Preferible: UI /portal/menu-admin cuando el WAR tenga la API admin.
-- =============================================================================

SET client_encoding TO 'UTF8';

-- --- Alta de cubo -----------------------------------------------------------
-- INSERT INTO sga_auth.menu_family (code, name, description, icon, color, sort_order, enabled, created_by)
-- VALUES ('demo', 'Demo', 'Cubo de prueba', 'box', '#0f7a6c', 200, true, 'MANUAL');

-- INSERT INTO sga_auth.menu_group (family_id, code, name, icon, sort_order, enabled, created_by)
-- SELECT id, 'demo-m0', 'Principal', 'folder', 10, true, 'MANUAL'
-- FROM sga_auth.menu_family WHERE code = 'demo';

-- INSERT INTO sga_auth.menu_group_item (group_id, menu_item_id, sort_order, created_by)
-- SELECT g.id, mi.id, 1, 'MANUAL'
-- FROM sga_auth.menu_group g
-- JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = 132
-- WHERE g.code = 'demo-m0'
-- ON CONFLICT DO NOTHING;

-- INSERT INTO sga_auth.role_menu_item (role_id, menu_item_id, created_by)
-- SELECT r.id, mi.id, 'MANUAL'
-- FROM sga_auth.roles r
-- JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = 132
-- WHERE r.nombre_role = 'OCE_SOPORTE'
-- ON CONFLICT DO NOTHING;

-- --- Rename ------------------------------------------------------------------
-- UPDATE sga_auth.menu_family SET name = 'Administración', updated_at = now()
-- WHERE code = 'admin';

-- UPDATE sga_auth.menu_group SET name = 'Gestión de Usuarios', updated_at = now()
-- WHERE code = 'admin-m6';

-- UPDATE sga_auth.menu_item SET title = 'Asignación de roles (SSO Admin)', updated_at = now()
-- WHERE legacy_menu_id = 132;

-- --- Orden (sort_order * 10) -------------------------------------------------
-- UPDATE sga_auth.menu_family SET sort_order = 10 WHERE code = 'admin';
-- UPDATE sga_auth.menu_group SET sort_order = 20 WHERE code = 'admin-m6';
-- UPDATE sga_auth.menu_group_item SET sort_order = 10
-- WHERE group_id = (SELECT id FROM sga_auth.menu_group WHERE code = 'admin-m6')
--   AND menu_item_id = (SELECT id FROM sga_auth.menu_item WHERE legacy_menu_id = 132);
