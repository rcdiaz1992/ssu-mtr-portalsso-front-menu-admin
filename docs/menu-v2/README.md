# Menú portal V2 — scripts a ejecutar en BD

Solo **SQL operativo** para `bds01` / esquema `sga_auth`.  
No mezclar estos fixes en el seed del repo SSO: el WAR y el portal consumen lo que haya en BD.

Conexión típica (dev):

```bash
psql -h 10.0.67.28 -p 5434 -U sga_auth -d bds01 -f docs/menu-v2/<script>.sql
```

| Script | Para qué |
|--------|----------|
| `00_PACK_SQL_ENVIO.md` | **Orden de envío** de todos los SQL desde el inicio del proyecto |
| `presentacion-flujo-sistema-sql.html` | **2 pantallas Archify**: flujo por sistema + flujo por SQL (V1 y V2 juntos) |
| `dual-write-sistema.html` | Archify: menu-admin → b-sso dual-write → Portal V2 / Menú V1 |
| `dual-write-sql.html` | Archify: cadena SQL tablas V2 + puente + V1 |
| `01_fix_asignacion_roles.sql` | Separar opciones SSO Admin vs RRHH y retarget de `asignaRol` → `gestionRoles` |
| `02_ejemplos_crud_cubo.sql` | Ejemplos: alta de cubo / rename (referencia; no correr a ciegas) |
| `03_gestor_contenido_cubos.sql` | Opción de cubo **Gestor de contenido…** (`PORTAL_ROUTE` → `/portal/menu-admin`) |
| `04_replicar_funcionalidad_v1_v2.sql` | Flujo integral SQL: crear cubo, enlazar opción, asignar rol y validar visibilidad por usuario |
| `05_alta_rol_opciones_menu_v1.sql` | Alta paso a paso de rol + tipo usuario OCE + permisos `modulo_role_menu` (menú LEGACY) |
| `06_alta_opcion_menu_admin_rrhh.sql` | Dual V1+V2: opción menu-admin + permiso `RRHH` (`menus`/`modulo_role_menu` + `menu_item`/`role_menu_item`) |
| `07_dual_write_v1_desde_admin.md` | Dual-write admin → V1 (resumen corto) |
| `flujo-admin-dual-v1-v2.html` | Wrapper 1 pantalla → Archify dual-write sistema |
| `menu-v1-v2.html` | Diagrama Archify V1/V2 (arquitectura) |
| `presentacion-tablas-menu-v2.html` | Presentación sencilla (slides) + estructura BD |
| `diagramas-flujo-proceso-er.html` | Diagramas SVG: flujos sencillos + ER técnico de tablas |
| `er-estructura-bd-menu-v2.html` | Diagrama Archify de estructura BD (tablas/FK sga_auth) |
| `uml-estructura-bd-menu-v2.html` | Diagramas UML (clases BD + actividad de visibilidad) |
| `diagram-assets/*.svg` | SVG pre-renderizados (incluye `07-er-bd-estructura.svg`) |
| `procesos-menu-v2.html` | Diagrama Archify de procesos (lanes negocio/admin/SSO/BD) |
| `er-asignacion-roles.html` | ER de asignación de roles (gestionRoles) |
| `er-servicios-validaciones.html` | ER + Archify: servicios, SQL y validaciones por camino |
| `roles-servicios-validaciones.html` | Archify técnico (servicios → tablas → validaciones) |

Gestor (WAR con API admin + FE): ruta `/portal/menu-admin`, también como opción de cubo tras correr `03_…sql`.
Soporta drag-and-drop de cubos/grupos/opciones con persistencia en BD.

### API admin (mutaciones en **POST** — CORS de b-sso bloquea PUT/DELETE)
| Método | Ruta | Uso |
|--------|------|-----|
| GET | `/rest/menu/admin/tree/{token}` | árbol V2 |
| GET | `/rest/menu/admin/catalog/{token}` | items OPTION, módulos, roles |
| POST | `/rest/menu/admin/{token}/family` | crear cubo |
| POST | `/rest/menu/admin/{token}/family/{id}` | renombrar cubo |
| POST | `/rest/menu/admin/{token}/group` | crear grupo |
| POST | `/rest/menu/admin/{token}/group/{id}` | renombrar grupo |
| POST | `/rest/menu/admin/{token}/item/{id}` | renombrar opción |
| POST | `/rest/menu/admin/{token}/reorder` | reordenar |
| POST | `/rest/menu/admin/{token}/link-option` | enlazar opción |
| POST | `/rest/menu/admin/{token}/unlink-option` | quitar del grupo `{ groupId, menuItemId }` |
| POST | `/rest/menu/admin/{token}/item-roles` | `{ menuItemId, roleIds: [] }` |
