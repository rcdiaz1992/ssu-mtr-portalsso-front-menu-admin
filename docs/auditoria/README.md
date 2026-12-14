# Material de auditoría · Portal SSO SUMA

Presentaciones HTML (abrir en el navegador; flechas ← → o botones).

| Archivo | Audiencia | Contenido |
|---------|-----------|-----------|
| [presentacion-auth-hibrido-keycloak-suma.html](./presentacion-auth-hibrido-keycloak-suma.html) | Seguridad / IAM | Cómo se genera el token SUMA hoy (UUID propio + JWT HS512), duración 2 h, comparativa con Keycloak, modelo híbrido sin romper módulos |
| [presentacion-portal-menu-roles-seguridad.html](./presentacion-portal-menu-roles-seguridad.html) | Auditoría general | Beneficios del nuevo frontend, menú V1/V2, roles de opción vs usuario, dual-write, checklist de seguridad |

## Token SUMA (ficha rápida)

| Ítem | Valor (código b-sso) |
|------|----------------------|
| Generación | `TokenUtil.getToken()` → `UUID.randomUUID()` |
| Persistencia | `sga_auth.sessiones` + Redis TTL 2 h |
| JWT opcional | `JwtUtils` HS512, **120 min**, secreto en servidor JBoss |
| Plugin | **No** — implementación propia SUMA |
| Ampliable | Sí (cambiar 2 h / 120 min en b-sso); impacto de seguridad |

Detalle narrativo: [`../AUTH-HIBRIDO.md`](../AUTH-HIBRIDO.md).
