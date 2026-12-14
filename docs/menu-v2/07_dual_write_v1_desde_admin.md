# Dual-write V1 desde menu-admin

**Idea:** un alta en el admin escribe V2 y también V1.

## Tablas nuevas (V2) → beneficio

| Tabla | Para qué |
|---|---|
| `menu_family` | Cubos editables |
| `menu_group` / `menu_group_item` | Carpetas y ubicación |
| `menu_item` / `menu_target` | Opción + destino |
| `role_menu_item` | Quién la ve |

**Beneficio:** reorganizar menú sin SQL; misma opción en portal V2 y menú V1.

## Flujo (4 líneas)

1. Crear cubo/grupo → también `menus` (+ `menu_opciones` en grupo)
2. Enlazar opción → puente `legacy_menu_id` (**consulta antes de crear**)
3. Roles → `role_menu_item` + `modulo_role_menu`
4. Baja → `enabled` + `menus.disabled` (**cascada** a opciones V1; el login V1 **no lista** `disabled`)

## Completo al guardar roles (WAR nuevo)

Al **Quién la ve → Guardar roles** el BE debe:

1. Crear/usar hoja V1 **dedicada** (mismo título + path); **no** reusar `#132` / `#2282` ni el canónico «Gestor de contenido…» solo por `menu-admin`
2. Colgar la hoja bajo la carpeta del grupo (`v2g:<code>`) — `menu_opciones.opcion_id` es UNIQUE (mueve el padre si hacía falta)
3. Dar permiso hoja (`modulo_id` = módulo) + raíces (`modulo_id` NULL) en carpeta y cubo

Sin redeploy del WAR, el front solo escribe V2 y V1 queda incompleto (hace falta SQL tipo `11_…g2…sql`).

## Dónde se ve (V2 ≠ V1)

| Capa | Qué editás en menu-admin | Ejemplo |
|------|---------------------------|---------|
| **V2** | Cubo → grupo → opción (`Mover a otro grupo`) | Administración y Soporte › gestor 2 › g2 |
| **V1** | Carpeta padre legacy (`menu_opciones`) — bloque «Carpeta padre en V1» | Gestión de Usuarios › g2 |

El cubo/grupo V2 **no obliga** la misma carpeta en V1: podés dejar g2 en Administración (V2) y colgarla bajo Gestión de Usuarios (V1) con **Guardar ubicación V1** + roles + re-login.

## V1 al cambiar módulo / path

No hay botón “Resolver V1”. Al **Guardar módulo / path**:

1. **TX1** persiste `menu_target` (módulo + path; `menu-admin` → `PORTAL_ROUTE`) y **commitea**
2. **TX2** busca `menus.id` con **módulo + url** en `modulo_role_menu` (curso V1 real)
3. Si no hay match válido: **crea** `menus` y enlaza — **no** reutiliza un `#` ajeno (ej. 2282 de otro permiso) solo por ser el puente viejo
4. Inserta filas en `modulo_role_menu` (sin `DELETE` masivo, para no tumbar menús compartidos ni la TX)

Si V1 falla, el módulo/path V2 **igual queda**. El API devuelve el estado `{ moduleId, path, legacyMenuId }` para que el front refresque el campo V1.

**Importante:** el front local pegá a `suma-dev` (`proxy.conf.json`). Hay que **redeployar** `b-sso.war` ahí; si no, el WAR viejo ignora `moduleId`/`path` y V1 sigue igual.

## Editar después del alta

| Campo | Cómo |
|---|---|
| Título | Guardar título |
| Módulo / Path | **Guardar módulo / path** → V1 automático |
| Roles | Quién la ve (roles) → V2 + V1 si hay puente |
| Baja | Dar de baja / Reactivar (cascada V1) |

Diagramas Archify (zoom): [`dual-write-sistema.html`](./dual-write-sistema.html) · [`dual-write-sql.html`](./dual-write-sql.html) · presentación [`presentacion-flujo-sistema-sql.html`](./presentacion-flujo-sistema-sql.html)
