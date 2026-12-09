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
2. Enlazar opción → puente `legacy_menu_id`
3. Roles → `role_menu_item` + `modulo_role_menu`
4. Baja → `enabled` + `menus.disabled`

Diagramas Archify (zoom): [`dual-write-sistema.html`](./dual-write-sistema.html) · [`dual-write-sql.html`](./dual-write-sql.html) · presentación [`presentacion-flujo-sistema-sql.html`](./presentacion-flujo-sistema-sql.html)
