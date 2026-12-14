# Material de auditoría · Portal SSO SUMA

Presentaciones HTML estilo **Aduana Nacional** (fondo salón + barra RGB, ventajas a la izquierda / desventajas a la derecha, animaciones). Abrir en el navegador; flechas ← →, botones, **F** pantalla completa.

| Archivo | Audiencia | Contenido |
|---------|-----------|-----------|
| [presentacion-auth-hibrido-keycloak-suma.html](./presentacion-auth-hibrido-keycloak-suma.html) | Seguridad / IAM | Token SUMA post-login (b-sso), tipo/duración/extensión, vs Keycloak híbrido |
| [presentacion-portal-menu-roles-seguridad.html](./presentacion-portal-menu-roles-seguridad.html) | Auditoría general | Portal/menú V1–V2, roles de opción vs sesión, dual-write, checklist |

Estilos compartidos: [`an-deck.css`](./an-deck.css) · assets en [`assets/`](./assets/).

## Token SUMA (ficha rápida)

| Ítem | Valor (código b-sso) |
|------|----------------------|
| Generación | `TokenUtil.getToken()` → `UUID.randomUUID()` |
| Persistencia | `sga_auth.sessiones` + Redis TTL 2 h |
| JWT opcional | `JwtUtils` HS512, **120 min**, secreto en servidor JBoss |
| Plugin | **No** — implementación propia SUMA |
| Ampliable | Sí (cambiar 2 h / 120 min en b-sso); impacto de seguridad |

Detalle narrativo: [`../AUTH-HIBRIDO.md`](../AUTH-HIBRIDO.md).
