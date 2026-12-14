-- =============================================================================
-- Verificar por qué una opción V2 (ej. cubo prueba / #2342) no se ve en menú V1
-- Usuario ejemplo: rol PKI_ADUANA — ajustar :legacy_id / nombres de rol
-- =============================================================================

-- A) Puente V2 → V1
SELECT mi.id AS v2_item, mi.title, mi.legacy_menu_id, mi.enabled,
       mt.path, mt.open_mode, mt.module_id, mod.codigo AS modulo
FROM sga_auth.menu_item mi
LEFT JOIN sga_auth.menu_target mt ON mt.menu_item_id = mi.id
LEFT JOIN sga_auth.modulos mod ON mod.id = mt.module_id
WHERE mi.title ILIKE '%cubo prueba%'
   OR mi.legacy_menu_id = 2342;

-- B) Roles en V2 (role_menu_item) — lo que marcaste en "Quién la ve"
SELECT r.nombre_role, rmi.menu_item_id
FROM sga_auth.role_menu_item rmi
JOIN sga_auth.roles r ON r.id = rmi.role_id
JOIN sga_auth.menu_item mi ON mi.id = rmi.menu_item_id
WHERE mi.legacy_menu_id = 2342
   OR mi.title ILIKE '%cubo prueba%';

-- C) Permiso V1 (OBLIGATORIO para ver en menú legacy)
--    Debe existir: menu_id=#2342 + modulo sso_admin + role PKI_ADUANA (y/o EXP_RRHH)
SELECT mrm.menu_id, m.titulo, m.url, m.disabled,
       mod.codigo AS modulo, r.nombre_role
FROM sga_auth.modulo_role_menu mrm
JOIN sga_auth.menus m ON m.id = mrm.menu_id
JOIN sga_auth.modulos mod ON mod.id = mrm.modulo_id
JOIN sga_auth.roles r ON r.id = mrm.role_id
WHERE mrm.menu_id = 2342
ORDER BY r.nombre_role, mod.codigo;

-- D) ¿Cuelga en el árbol V1? (menu_opciones: padre → hijo)
SELECT padre.id AS padre_id, padre.titulo AS padre, padre.url AS padre_url,
       hijo.id AS hijo_id, hijo.titulo AS hijo, hijo.url AS hijo_url
FROM sga_auth.menu_opciones mo
JOIN sga_auth.menus padre ON padre.id = mo.menu_id
JOIN sga_auth.menus hijo ON hijo.id = mo.opcion_id
WHERE hijo.id = 2342;

-- E) Si C) está vacío para PKI_ADUANA, insertar (equivalente a lo que hace el WAR al guardar roles)
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT 2342, mod.id, r.id
FROM sga_auth.modulos mod
CROSS JOIN sga_auth.roles r
WHERE mod.codigo = 'sso_admin'
  AND r.nombre_role IN ('PKI_ADUANA', 'EXP_RRHH')
  AND COALESCE(r.disabled, false) = false
ON CONFLICT DO NOTHING;

-- F) Si D) está vacío, la opción no tiene padre V1: colgar bajo el grupo sintético del gestor
--    (url típica v2g:<codigo_grupo> creada por menu-admin)
INSERT INTO sga_auth.menu_opciones (menu_id, opcion_id)
SELECT padre.id, 2342
FROM sga_auth.menus padre
WHERE padre.url LIKE 'v2g:%'
  AND padre.titulo ILIKE '%Gestor de menú 2%'
ON CONFLICT DO NOTHING;

-- G) CAUSA FRECUENTE aunque C y D estén OK:
--    El login V1 solo carga raíces con modulo_id IS NULL, luego hijos con módulo.
--    Si el padre de #2342 (v2g:…) NO tiene fila mrm con modulo_id NULL + rol del usuario,
--    la hoja nunca se alcanza.
SELECT padre.id, padre.titulo, padre.url, mrm.modulo_id, r.nombre_role
FROM sga_auth.menu_opciones mo
JOIN sga_auth.menus padre ON padre.id = mo.menu_id
LEFT JOIN sga_auth.modulo_role_menu mrm ON mrm.menu_id = padre.id
LEFT JOIN sga_auth.roles r ON r.id = mrm.role_id
WHERE mo.opcion_id = 2342;

-- H) Arreglo inmediato: dar el padre (y abuelos) como raíz V1 a los roles
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT DISTINCT mo.menu_id, NULL, r.id
FROM sga_auth.menu_opciones mo
CROSS JOIN sga_auth.roles r
WHERE mo.opcion_id = 2342
  AND r.nombre_role IN ('PKI_ADUANA', 'EXP_RRHH')
  AND COALESCE(r.disabled, false) = false
ON CONFLICT DO NOTHING;

-- Si el padre cuelga de otro (v2f: cubo), repetir un nivel arriba
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
SELECT DISTINCT mo2.menu_id, NULL, r.id
FROM sga_auth.menu_opciones mo
JOIN sga_auth.menu_opciones mo2 ON mo2.opcion_id = mo.menu_id
CROSS JOIN sga_auth.roles r
WHERE mo.opcion_id = 2342
  AND r.nombre_role IN ('PKI_ADUANA', 'EXP_RRHH')
  AND COALESCE(r.disabled, false) = false
ON CONFLICT DO NOTHING;
