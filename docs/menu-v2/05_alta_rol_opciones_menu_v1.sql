-- =============================================================================
-- Alta de rol + opciones de menú SUMA (camino LEGACY V1)
-- Caso ejemplo: EXPT_YPFB / "PARA TRANSCRIPCIÓN YPFB"
-- Esquema: sga_param + sga_auth
-- =============================================================================
-- ORDEN OBLIGATORIO (dependencias):
--  1) Tipo de usuario OCE (param)
--  2) Rol SSO (sga_auth.roles)
--  3) Relación operador ↔ tipo_usuario ↔ rol (param)
--  4) Permisos de menú V1 (modulo_role_menu → menus)
--  5) Verificación
--
-- NOTA V2:
--  Esto habilita opciones en menú LEGACY (modulo_role_menu).
--  Si también se usa menú portal V2, además hace falta:
--    - menu_item (o legacy_menu_id existente)
--    - menu_group_item (ubicación en cubo)
--    - role_menu_item (rol ↔ opción V2)
-- =============================================================================

SET client_encoding TO 'UTF8';
BEGIN;

-- -----------------------------------------------------------------------------
-- PASO 0. Variables lógicas (reemplazar XXXX al ejecutar)
-- -----------------------------------------------------------------------------
-- v_tipo_usuario_id  := id de sga_param.oce_tipo_usuario (esperado ~7)
-- v_role_id          := id de sga_auth.roles.nombre_role = 'EXPT_YPFB'
-- v_operador_id      := 2  -- Exportador
-- v_role_name        := 'EXPT_YPFB'

-- -----------------------------------------------------------------------------
-- PASO 1. Tipo de usuario OCE (catálogo paramétrico)
-- Tabla: sga_param.oce_tipo_usuario
-- Para qué: define el "tipo de usuario OCE" y el/los roles asociados.
-- -----------------------------------------------------------------------------
SELECT * FROM sga_param.oce_tipo_usuario;

INSERT INTO sga_param.oce_tipo_usuario (
  disabled, tu_descripcion, tu_roles, creation_date, modification_date
)
VALUES (
  false,
  'PARA TRANSCRIPCIÓN YPFB',
  'OCE_USUARIO_TRANSCRIPTOR_YPFB',
  NOW(),
  NOW()
)
-- Si ya existe por descripción, evita duplicar (ajustar condición si aplica):
-- ON CONFLICT DO NOTHING
;

-- Obtener el id generado (esperado 7)
SELECT id, tu_descripcion, tu_roles
FROM sga_param.oce_tipo_usuario
WHERE tu_descripcion = 'PARA TRANSCRIPCIÓN YPFB'
ORDER BY id DESC
LIMIT 1;
-- => guardar como v_tipo_usuario_id

-- -----------------------------------------------------------------------------
-- PASO 2. Crear el rol SSO
-- Tabla: sga_auth.roles
-- Para qué: el rol real que usa autenticación/autorización SUMA.
-- -----------------------------------------------------------------------------
INSERT INTO sga_auth.roles (
  disabled,
  "version",
  created_at,
  created_by,
  updated_at,
  updated_by,
  descripcion,
  nombre_role,
  permitir_cambiar_password,
  role_operador
)
VALUES (
  false,
  0,
  NOW(),
  'ADMSALIDA',
  NULL,
  NULL,
  'EXPORTADOR - TRANSCRIPTOR - YPFB',
  'EXPT_YPFB',          -- UNIQUE
  true,
  true
)
ON CONFLICT (nombre_role) DO UPDATE
SET
  descripcion = EXCLUDED.descripcion,
  permitir_cambiar_password = EXCLUDED.permitir_cambiar_password,
  role_operador = EXCLUDED.role_operador,
  updated_at = NOW(),
  updated_by = 'ADMSALIDA';

SELECT id, nombre_role, descripcion, role_operador, disabled
FROM sga_auth.roles
WHERE nombre_role = 'EXPT_YPFB';
-- => guardar como v_role_id

-- -----------------------------------------------------------------------------
-- PASO 3. Relacionar operador + tipo usuario + rol
-- Tabla: sga_param.operador_tipo_usuario_rol
-- Para qué: indica que ese tipo de usuario OCE (para un operador, ej. Exportador)
--           puede usar ese rol.
-- -----------------------------------------------------------------------------
SELECT * FROM sga_param.operador_tipo_usuario_rol;

INSERT INTO sga_param.operador_tipo_usuario_rol (
  desde,
  rol_id,
  tipo_usuario_id,
  operador_id
)
VALUES (
  '2024-11-26',
  'EXPT_YPFB',          -- nombre del rol (según diseño actual de esta tabla)
  7,                   -- v_tipo_usuario_id (PASO 1)
  2                    -- operador_id = Exportador
);

-- Verificar relación
SELECT *
FROM sga_param.operador_tipo_usuario_rol
WHERE rol_id = 'EXPT_YPFB'
  AND tipo_usuario_id = 7
  AND operador_id = 2;

-- -----------------------------------------------------------------------------
-- PASO 4. Identificar opciones de menú (LEGACY V1)
-- Tabla: sga_auth.menus
-- Para qué: ubicar menu_id reales por título antes de dar permiso.
-- -----------------------------------------------------------------------------
SELECT id, titulo, descripcion, url
FROM sga_auth.menus
WHERE titulo ILIKE '%Constancia%'
   OR titulo ILIKE '%Consulta Salida%'
   OR titulo ILIKE '%Solicitar constan%'
   OR titulo ILIKE '%Mis C%'
   OR titulo ILIKE '%Ingreso de M%'
   OR titulo ILIKE '%Visualizar t%'
   OR titulo ILIKE '%Mis DIM Pagos%'
   OR titulo ILIKE '%Depósito%'
   OR titulo ILIKE '%Mis partes%'
   OR titulo ILIKE '%Mis Dep%'
ORDER BY id;

-- IDs de referencia del caso:
-- 718  CONSTANCIA DE ENTREGA (menú grande)
-- 629  Solicitar constancia de entrega
-- 2003 Mis C.E
-- 600  Ingreso de mercancías (menú grande)
-- 476  Visualizar tickets
-- 672  Mis DIM Pagos
-- 618  Depósito (menú grande)
-- 1005 Mis partes de recepción
-- 1017 Mis depósitos
-- 437  Consulta Salida (consulta auxiliar)

-- -----------------------------------------------------------------------------
-- PASO 5. Dar permiso de menú al rol (LEGACY V1)
-- Tabla: sga_auth.modulo_role_menu
-- Para qué: "este rol puede ver esta opción (menu_id) en este módulo".
-- Regla:
--  - menú grande/padre: modulo_id = NULL
--  - submenu/opción: modulo_id = módulo funcional (ej. 614, 611, 601)
-- -----------------------------------------------------------------------------

-- 5.1 Ver permisos actuales del rol
SELECT
  rm.menu_id,
  m.titulo,
  m.url,
  rm.modulo_id,
  mo.codigo AS modulo_codigo,
  rm.role_id,
  ro.nombre_role
FROM sga_auth.modulo_role_menu rm
LEFT JOIN sga_auth.menus m ON m.id = rm.menu_id
LEFT JOIN sga_auth.modulos mo ON mo.id = rm.modulo_id
LEFT JOIN sga_auth.roles ro ON ro.id = rm.role_id
WHERE ro.nombre_role = 'EXPT_YPFB'
ORDER BY rm.menu_id;

-- 5.2 Insertar permisos (reemplazar XXXX por v_role_id)
-- CONSTANCIA DE ENTREGA
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (718, NULL, XXXX)   -- menú grande
ON CONFLICT DO NOTHING;

INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (629, 614, XXXX)    -- Solicitar constancia
ON CONFLICT DO NOTHING;

INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (2003, 614, XXXX)   -- Mis C.E
ON CONFLICT DO NOTHING;

-- INGRESO DE MERCANCÍAS
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (600, NULL, XXXX)   -- menú grande
ON CONFLICT DO NOTHING;

INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (476, 611, XXXX)    -- Visualizar tickets
ON CONFLICT DO NOTHING;

INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (672, 601, XXXX)    -- Mis DIM Pagos
ON CONFLICT DO NOTHING;

-- DEPÓSITO
INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (618, NULL, XXXX)   -- menú grande
ON CONFLICT DO NOTHING;

INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (1005, 614, XXXX)   -- Mis partes de recepción
ON CONFLICT DO NOTHING;

INSERT INTO sga_auth.modulo_role_menu (menu_id, modulo_id, role_id)
VALUES (1017, 614, XXXX)   -- Mis depósitos
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- PASO 6. Verificación final
-- -----------------------------------------------------------------------------
-- 6.1 Rol existe
SELECT id, nombre_role, descripcion, role_operador
FROM sga_auth.roles
WHERE nombre_role = 'EXPT_YPFB';

-- 6.2 Tipo usuario + relación operador
SELECT tu.id, tu.tu_descripcion, tu.tu_roles, otr.operador_id, otr.rol_id, otr.desde
FROM sga_param.oce_tipo_usuario tu
LEFT JOIN sga_param.operador_tipo_usuario_rol otr
  ON otr.tipo_usuario_id = tu.id
WHERE tu.tu_descripcion = 'PARA TRANSCRIPCIÓN YPFB';

-- 6.3 Menús habilitados para el rol
SELECT
  rm.menu_id,
  m.titulo,
  CASE WHEN rm.modulo_id IS NULL THEN 'PADRE' ELSE 'HIJO' END AS nivel,
  mo.codigo AS modulo_codigo,
  mo.nombre AS modulo_nombre,
  ro.nombre_role
FROM sga_auth.modulo_role_menu rm
JOIN sga_auth.roles ro ON ro.id = rm.role_id
LEFT JOIN sga_auth.menus m ON m.id = rm.menu_id
LEFT JOIN sga_auth.modulos mo ON mo.id = rm.modulo_id
WHERE ro.nombre_role = 'EXPT_YPFB'
ORDER BY nivel DESC, m.titulo;

-- 6.4 (Opcional) Revisar menús específicos
SELECT rm.menu_id, m.titulo, rm.modulo_id, mo.codigo, ro.nombre_role
FROM sga_auth.modulo_role_menu rm
LEFT JOIN sga_auth.menus m ON m.id = rm.menu_id
LEFT JOIN sga_auth.modulos mo ON mo.id = rm.modulo_id
LEFT JOIN sga_auth.roles ro ON ro.id = rm.role_id
WHERE rm.menu_id IN (718, 629, 2003, 600, 476, 672, 618, 1005, 1017, 437)
ORDER BY rm.menu_id, ro.nombre_role;

COMMIT;

-- =============================================================================
-- CHECKLIST RÁPIDO PARA AGREGAR UNA NUEVA OPCIÓN A UN ROL YA EXISTENTE
-- =============================================================================
-- 1) Buscar el menú:
--    SELECT id, titulo, url FROM sga_auth.menus WHERE titulo ILIKE '%texto%';
-- 2) Si es menú grande/padre:
--    INSERT INTO sga_auth.modulo_role_menu(menu_id, modulo_id, role_id)
--    VALUES (<menu_id>, NULL, <role_id>);
-- 3) Si es submenu/opción:
--    INSERT INTO sga_auth.modulo_role_menu(menu_id, modulo_id, role_id)
--    VALUES (<menu_id>, <modulo_id>, <role_id>);
-- 4) Verificar:
--    SELECT * FROM sga_auth.modulo_role_menu WHERE role_id = <role_id> AND menu_id = <menu_id>;
-- 5) Probar login con un usuario que tenga ese rol y confirmar que ve la opción.
-- =============================================================================
