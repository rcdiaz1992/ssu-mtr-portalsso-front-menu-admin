-- =============================================================================
-- ARREGLO: opción V2 "g2" (menu_item 348) no se ve como "g2" en menú V1
-- Rol: PKI_ADUANA
--
-- Hallazgo en bds01 (2026-12-13):
--   * V2 OK: role_menu_item → PKI_ADUANA
--   * legacy_menu_id = 132 REUSA "Asignación de roles" (url gestionRoles)
--     → en V1 ya sale #132, pero con título/url viejos, NO como "g2"
--   * Carpeta V1 del grupo "gestor 2" = menus #2345 (v2g:gestorMenu)
--     bajo cubo #2339 (v2f:admin) — sin hijos y SIN raiz (modulo_id NULL) para PKI
--   * Login V1 solo lista raíces con modulo_id IS NULL, luego hijos con módulo
--
-- NO se modifica #132 (rompería Asignación de roles).
-- Se crea un menus V1 propio para g2 y se actualiza el puente.
-- =============================================================================

SET client_encoding TO 'UTF8';
BEGIN;

-- 1) Menú V1 propio para g2 (si aún no existe por título+url)
INSERT INTO sga_auth.menus (titulo, descripcion, url, orden, disabled, created_at, created_by)
SELECT 'g2', 'g2 (portal menu-admin)', 'menu-admin', 20, false, now(), 'PORTAL_ADMIN'
WHERE NOT EXISTS (
  SELECT 1 FROM sga_auth.menus
  WHERE titulo = 'g2' AND url = 'menu-admin' AND COALESCE(disabled, false) = false
);

-- 2) Puente V2 → nuevo V1 (dejar #132 intacto)
UPDATE sga_auth.menu_item mi
SET legacy_menu_id = m.id,
    updated_at = now(),
    updated_by = 'PORTAL_ADMIN'
FROM sga_auth.menus m
WHERE mi.id = 348
  AND m.titulo = 'g2'
  AND m.url = 'menu-admin'
  AND COALESCE(m.disabled, false) = false
  AND mi.legacy_menu_id IS DISTINCT FROM m.id;

-- 3) Permiso hoja: g2 + sso_admin + PKI_ADUANA
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT m.id, mod.id, r.id
FROM sga_auth.menus m
CROSS JOIN sga_auth.modulos mod
CROSS JOIN sga_auth.roles r
WHERE m.titulo = 'g2' AND m.url = 'menu-admin'
  AND mod.codigo = 'sso_admin'
  AND r.nombre_role = 'PKI_ADUANA'
  AND COALESCE(r.disabled, false) = false
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.modulo_role_menu x
    WHERE x.menu_id = m.id AND x.role_id = r.id
  );

-- Si ya existía fila (menu_id, role_id) sin módulo, forzar módulo hoja
UPDATE sga_auth.modulo_role_menu mrm
SET modulo_id = mod.id
FROM sga_auth.menus m, sga_auth.modulos mod, sga_auth.roles r
WHERE mrm.menu_id = m.id
  AND m.titulo = 'g2' AND m.url = 'menu-admin'
  AND mod.codigo = 'sso_admin'
  AND r.nombre_role = 'PKI_ADUANA'
  AND mrm.role_id = r.id
  AND mrm.modulo_id IS NULL;

-- 4) Colgar g2 bajo carpeta V1 "gestor 2" (#2345)
--    menu_opciones.opcion_id es UNIQUE → un solo padre
INSERT INTO sga_auth.menu_opciones (menu_id, opcion_id)
SELECT 2345, m.id
FROM sga_auth.menus m
WHERE m.titulo = 'g2' AND m.url = 'menu-admin'
  AND NOT EXISTS (SELECT 1 FROM sga_auth.menu_opciones x WHERE x.opcion_id = m.id);

-- Si ya tenía otro padre, moverla a gestor 2
UPDATE sga_auth.menu_opciones mo
SET menu_id = 2345
FROM sga_auth.menus m
WHERE mo.opcion_id = m.id
  AND m.titulo = 'g2' AND m.url = 'menu-admin'
  AND mo.menu_id <> 2345;

-- 5) Raíces V1 para PKI: carpeta gestor 2 + cubo Administración y Soporte
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT x.menu_id, NULL, r.id
FROM (VALUES (2345), (2339)) AS x(menu_id)
CROSS JOIN sga_auth.roles r
WHERE r.nombre_role = 'PKI_ADUANA'
  AND COALESCE(r.disabled, false) = false
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.modulo_role_menu mrm
    WHERE mrm.menu_id = x.menu_id AND mrm.role_id = r.id
  );

-- 6) Mismo arreglo para "cubo prueba 2 3" (#2342): raíz en padre 2341 + cubo 2339
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT x.menu_id, NULL, r.id
FROM (VALUES (2341), (2339)) AS x(menu_id)
CROSS JOIN sga_auth.roles r
WHERE r.nombre_role = 'PKI_ADUANA'
  AND COALESCE(r.disabled, false) = false
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.modulo_role_menu mrm
    WHERE mrm.menu_id = x.menu_id AND mrm.role_id = r.id
  );

-- 7) Verificación (simula login V1)
WITH role AS (SELECT id FROM sga_auth.roles WHERE nombre_role = 'PKI_ADUANA'),
raices AS (
  SELECT DISTINCT m.id, m.titulo
  FROM sga_auth.modulo_role_menu mrm
  JOIN sga_auth.menus m ON m.id = mrm.menu_id
  JOIN role r ON mrm.role_id = r.id
  WHERE mrm.modulo_id IS NULL AND COALESCE(m.disabled, false) = false
)
SELECT o.menu_id AS padre_id, p.titulo AS padre, b.id AS hijo_id, b.titulo AS hijo, b.url
FROM sga_auth.menu_opciones o
JOIN sga_auth.menus p ON p.id = o.menu_id
JOIN sga_auth.menus b ON o.opcion_id = b.id
JOIN sga_auth.modulo_role_menu mrm ON mrm.menu_id = b.id
JOIN role r ON mrm.role_id = r.id
WHERE o.menu_id IN (SELECT id FROM raices)
  AND mrm.modulo_id IS NOT NULL
  AND (b.titulo IN ('g2', 'cubo prueba 2 3') OR b.url = 'menu-admin')
ORDER BY p.titulo, b.titulo;

SELECT mi.id AS v2_item, mi.title, mi.legacy_menu_id, m.titulo AS v1_titulo, m.url AS v1_url
FROM sga_auth.menu_item mi
JOIN sga_auth.menus m ON m.id = mi.legacy_menu_id
WHERE mi.id = 348;

COMMIT;

-- Tras ejecutar: cerrar sesión del usuario PKI_ADUANA y volver a entrar.
-- Debería verse: Administración y Soporte → gestor 2 → g2
