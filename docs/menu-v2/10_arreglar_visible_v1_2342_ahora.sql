-- =============================================================================
-- ARREGLO YA: que #2342 se vea en menú V1 para PKI_ADUANA / EXP_RRHH
-- Causa: el login solo lista raíces con modulo_id IS NULL; el padre v2g: no tenía
--        ese permiso, o la hoja no colgaba de un padre ya visible (como el de #132).
-- =============================================================================

SET client_encoding TO 'UTF8';
BEGIN;

-- 1) Hoja: permiso con módulo sso_admin (por si faltara)
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT 2342, mod.id, r.id
FROM sga_auth.modulos mod
CROSS JOIN sga_auth.roles r
WHERE mod.codigo = 'sso_admin'
  AND r.nombre_role IN ('PKI_ADUANA', 'EXP_RRHH')
  AND COALESCE(r.disabled, false) = false
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.modulo_role_menu x
    WHERE x.menu_id = 2342 AND x.modulo_id = mod.id AND x.role_id = r.id
  );

-- 2) Padres actuales de #2342 → raíces V1 (modulo_id NULL) para esos roles
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT DISTINCT mo.menu_id, NULL, r.id
FROM sga_auth.menu_opciones mo
CROSS JOIN sga_auth.roles r
WHERE mo.opcion_id = 2342
  AND r.nombre_role IN ('PKI_ADUANA', 'EXP_RRHH')
  AND COALESCE(r.disabled, false) = false
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.modulo_role_menu x
    WHERE x.menu_id = mo.menu_id AND x.role_id = r.id AND x.modulo_id IS NULL
  );

-- 3) Abuelos (cubo v2f:) también como raíz
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT DISTINCT mo2.menu_id, NULL, r.id
FROM sga_auth.menu_opciones mo
JOIN sga_auth.menu_opciones mo2 ON mo2.opcion_id = mo.menu_id
CROSS JOIN sga_auth.roles r
WHERE mo.opcion_id = 2342
  AND r.nombre_role IN ('PKI_ADUANA', 'EXP_RRHH')
  AND COALESCE(r.disabled, false) = false
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.modulo_role_menu x
    WHERE x.menu_id = mo2.menu_id AND x.role_id = r.id AND x.modulo_id IS NULL
  );

-- 4) Como SQL 06: colgar #2342 del/los mismos padres que #132 (opción ya visible en V1)
INSERT INTO sga_auth.menu_opciones (menu_id, opcion_id)
SELECT DISTINCT mo.menu_id, 2342
FROM sga_auth.menu_opciones mo
WHERE mo.opcion_id = 132
  AND NOT EXISTS (
    SELECT 1 FROM sga_auth.menu_opciones x
    WHERE x.menu_id = mo.menu_id AND x.opcion_id = 2342
  );

-- 5) Verificación: ¿PKI_ADUANA ve la hoja bajo algún padre raíz?
SELECT r.nombre_role,
       padre.id AS padre_id, padre.titulo AS padre, padre.url AS padre_url,
       CASE WHEN mrm_padre.menu_id IS NULL THEN 'PADRE SIN raiz (modulo null)' ELSE 'padre OK raíz' END AS padre_ok,
       hijo.id AS hijo_id, hijo.titulo AS hijo,
       CASE WHEN mrm_hijo.menu_id IS NULL THEN 'HOJA SIN permiso modulo' ELSE 'hoja OK' END AS hoja_ok
FROM sga_auth.roles r
CROSS JOIN sga_auth.menu_opciones mo
JOIN sga_auth.menus padre ON padre.id = mo.menu_id
JOIN sga_auth.menus hijo ON hijo.id = mo.opcion_id AND hijo.id = 2342
LEFT JOIN sga_auth.modulo_role_menu mrm_padre
  ON mrm_padre.menu_id = padre.id AND mrm_padre.role_id = r.id AND mrm_padre.modulo_id IS NULL
LEFT JOIN sga_auth.modulo_role_menu mrm_hijo
  ON mrm_hijo.menu_id = hijo.id AND mrm_hijo.role_id = r.id AND mrm_hijo.modulo_id IS NOT NULL
WHERE r.nombre_role = 'PKI_ADUANA';

COMMIT;

-- Tras ejecutar: cerrar sesión jvedia y volver a entrar al portal V1.
-- Debería verse bajo el padre de "Asignación de roles" (#132) y/o bajo la carpeta v2g del gestor.
