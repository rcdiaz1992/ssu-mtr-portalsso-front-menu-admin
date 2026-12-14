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
Keycloak de la VM (`http://localhost:8888`, realm `suma`, cliente `suma-portal-ux`). En modo
`keycloakSumaSession: 'formulario'` el formulario envía usuario y contraseña a Keycloak (*direct grant*)
y el usuario elige el segundo factor: **código por correo (OTP)** o **aplicación autenticadora (TOTP /
Google Authenticator)**. Puede configurar el autenticador en un **modal con QR** (sin Account Console).
Verificado el código, abre la sesión de b-sso (menú, roles, módulos); la contraseña se escribe una vez.
Opcionalmente **confiar en el dispositivo** (`trusted_device` / `trusted_device_trust`) omite el 2FA en
logins siguientes (`keycloak-sso-suma-spi/docs/contrato-api-sso.md` §5). Bitácora VM TOTP:
[`../vm_local/cambios_locales.md`](../vm_local/cambios_locales.md).
La alternativa con la página de Keycloak es el canje de token (`'canje'`), que necesita un endpoint
nuevo en b-sso ([`docs/canje-keycloak/`](docs/canje-keycloak/README.md)).
Arquitectura: [`Readme-Arquitectura.md`](Readme-Arquitectura.md). Detalle: [`docs/AUTH-HIBRIDO.md`](docs/AUTH-HIBRIDO.md).
