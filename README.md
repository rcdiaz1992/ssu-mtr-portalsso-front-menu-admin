# SUMA Portal UX (Angular)

App Angular 16. **La entrada del portal es el login** (`/login`).  
Backend: API SSO existente (`b-sso`). Docs: [`docs/PORTAL-UNIFICADO.md`](docs/PORTAL-UNIFICADO.md), [`docs/ENTRADA-PORTAL.md`](docs/ENTRADA-PORTAL.md).

## Flujo

| Ruta | Descripción |
|------|-------------|
| `/` → `/login` | Puerta del portal (operadores y técnicos) |
| `/login/registro` | Accesos 1·3·4 (login con canal) · 2 MFA · 5 Charter |
| `/login/olvidar-clave` | Recuperación de clave |
| `/login/reset/...` | Nueva clave (token del correo) |
| `/portal` | Shell post-login + menú |

## Arranque local

```bash
npm install
npm start
```

Abre http://localhost:4200 → redirige a `/login`.

Proxy API: `proxy.conf.js` / `proxy.conf.json` → `b-sso` en suma-dev.

## Ingreso con Keycloak

En local (`environment.ts`, `keycloakLogin: true`) `/login` ofrece *Ingresar con SSO SUMA* contra el
Keycloak de la VM de desarrollo (`http://localhost:8888`, realm `suma`, cliente `suma-portal-ux`, con código
de verificación por correo). El formulario de `/login` envía usuario y contraseña a Keycloak, pide el
código que llega al correo y, verificado, abre la sesión de b-sso con el mismo servicio del ingreso
clásico, con lo que se cargan menú, roles y módulos (`keycloakSumaSession: 'formulario'`; la contraseña
se escribe una vez). Opcionalmente el usuario puede **confiar en el dispositivo** (UUID en
`localStorage`, params `trusted_device` / `trusted_device_trust`) para omitir el OTP en logins
siguientes — requiere SPI + b-sso actualizados (`keycloak-sso-suma-spi/docs/contrato-api-sso.md` §5).
La alternativa con la página de Keycloak es el canje de token (`'canje'`), que necesita un endpoint
nuevo en b-sso (contrato y referencia en [`docs/canje-keycloak/`](docs/canje-keycloak/README.md)).
Arquitectura y diagramas: [`Readme-Arquitectura.md`](Readme-Arquitectura.md). Detalle y cliente:
[`docs/AUTH-HIBRIDO.md`](docs/AUTH-HIBRIDO.md).
