# Material de auditoría · Portal SSO SUMA

Presentaciones HTML estilo **Aduana Nacional** (fondo salón + barra RGB, ventajas a la izquierda / puntos de atención a la derecha, animaciones). Abrir en el navegador; flechas ← →, botones, **F** pantalla completa.

Enfoque para auditoría: **seguridad de la información** y **trazabilidad**, con lenguaje general (no técnico). Las ventajas muestran mejora frente al modelo actual; los puntos de atención son gobernanza / riesgos residuales, no “fallas del cambio”.

Ambas decks incluyen una diapositiva **Abreviaturas en breve** (UX, SSO, b-sso, OCE, legacy, V1/V2, MFA, etc.).

| Archivo | Audiencia | Contenido |
|---------|-----------|-----------|
| [presentacion-auth-hibrido-keycloak-suma.html](./presentacion-auth-hibrido-keycloak-suma.html) | Seguridad / auditoría | Keycloak + OTP correo (2FA), SPI, trusted device, evolución TOTP; coexistencia con sesión SUMA |
| [presentacion-portal-menu-roles-seguridad.html](./presentacion-portal-menu-roles-seguridad.html) | Auditoría general | Gestión de menú sin SQL directo, control de roles, trazabilidad de cambios |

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
