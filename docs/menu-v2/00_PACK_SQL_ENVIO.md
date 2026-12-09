# Pack SQL — qué enviar (orden desde el inicio del proyecto)

Ambiente típico: `bds01` / esquema `sga_auth`.  
Conexión:

```bash
psql -h 10.0.67.28 -p 5434 -U sga_auth -d bds01
```

## A) Base V2 (repo SSO — una vez por ambiente)

Ruta SSO: `suma_gitnuevo/sso/backEnd/sql/menu-v2/`

| # | Script | ¿Correr? | Qué hace |
|---|--------|----------|----------|
| A1 | `01_ddl_and_migrate_legacy.sql` | **Obligatorio** | Crea tablas V2 + migra puentes legacy |
| A2 | `02_seed_v2_sql_only.sql` | Solo si el ambiente no tiene cubos base | Seed inicial de familias/grupos/opciones |

## B) Operativos de este proyecto (repo portal — `docs/menu-v2/`)

| # | Script | ¿Correr? | Qué hace |
|---|--------|----------|----------|
| B1 | `01_fix_asignacion_roles.sql` | **Sí** (si aún no se aplicó) | Separa 132/2282 y retarget `gestionRoles` |
| B2 | `03_gestor_contenido_cubos.sql` | Opcional si ya corrés B3 | Alta V2 gestor cubos |
| B3 | `06_alta_opcion_menu_admin_rrhh.sql` | **Sí** | Dual V1+V2 menu-admin + rol RRHH |
| B4 | `05_alta_rol_opciones_menu_v1.sql` | Solo si necesitás un rol nuevo | Plantilla alta rol + permisos V1 |

## C) Solo referencia (no enviar a ciegas)

| Script | Uso |
|--------|-----|
| `02_ejemplos_crud_cubo.sql` | Ejemplos CRUD |
| `04_replicar_funcionalidad_v1_v2.sql` | Demo integral SQL |
| `07_dual_write_v1_desde_admin.md` | Ya lo hace el WAR (admin); no es SQL |

## Orden mínimo recomendado (envio)

```text
1. A1  01_ddl_and_migrate_legacy.sql     (SSO)
2. A2  02_seed_v2_sql_only.sql           (SSO, si hace falta)
3. B1  01_fix_asignacion_roles.sql
4. B3  06_alta_opcion_menu_admin_rrhh.sql
```

Luego: desplegar **WAR b-sso** (dual-write + iconos grupo + baja) y el **front** portal.

## Verificación rápida post-SQL

```sql
-- Tablas V2
SELECT 'menu_family' t, count(*) FROM sga_auth.menu_family
UNION ALL SELECT 'menu_item', count(*) FROM sga_auth.menu_item
UNION ALL SELECT 'role_menu_item', count(*) FROM sga_auth.role_menu_item;

-- Opción menu-admin puenteada
SELECT m.id, m.titulo, m.url, mi.id AS item_id, mi.legacy_menu_id
FROM sga_auth.menus m
LEFT JOIN sga_auth.menu_item mi ON mi.legacy_menu_id = m.id
WHERE m.url = 'menu-admin';
```
