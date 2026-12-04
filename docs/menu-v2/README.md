# Menú portal V2 — scripts a ejecutar en BD

Solo **SQL operativo** para `bds01` / esquema `sga_auth`.  
No mezclar estos fixes en el seed del repo SSO: el WAR y el portal consumen lo que haya en BD.

Conexión típica (dev):

```bash
psql -h 10.0.67.28 -p 5434 -U sga_auth -d bds01 -f docs/menu-v2/<script>.sql
```

| Script | Para qué |
|--------|----------|
| `01_fix_asignacion_roles.sql` | Separar opciones SSO Admin vs RRHH y retarget de `asignaRol` → `gestionRoles` |
| `02_ejemplos_crud_cubo.sql` | Ejemplos: alta de cubo / rename (referencia; no correr a ciegas) |

Admin UI del portal (WAR con API admin): `/portal/menu-admin`

### Fase 2 — API
| Método | Ruta | Uso |
|--------|------|-----|
| GET | `/rest/menu/admin/catalog/{token}` | items OPTION, módulos, roles |
| POST | `/rest/menu/admin/{token}/link-option` | `groupId`, `menuItemId`, opcional `moduleId`+`path` |
| DELETE | `/rest/menu/admin/{token}/group/{groupId}/item/{menuItemId}` | quitar del grupo |
| PUT | `/rest/menu/admin/{token}/item-roles` | `{ menuItemId, roleIds: [] }` |
