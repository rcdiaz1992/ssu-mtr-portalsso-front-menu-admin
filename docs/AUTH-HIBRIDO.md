# Auth híbrido: Keycloak + token SUMA (b-sso)

Diagramas y catálogo de componentes del ingreso actual:
[`../Readme-Arquitectura.md`](../Readme-Arquitectura.md).

## Objetivo

Pasar el portal a **Keycloak** como SIAN (`sfj-mfi-fiscalizacion-front`) y SIGRAT (`sfj-mat-sigrat-front`), **sin romper** los módulos que hoy dependen del **token de sesión SUMA** generado por `b-sso`.

## Dos credenciales

| Capa | Origen | Uso |
|------|--------|-----|
| **Keycloak** | `keycloak-js` / `@aduana/an-core` | Identidad, roles (`user_info` en ID token), `Authorization: Bearer` hacia APIs nuevas |
| **Token SUMA** | `b-sso` (`TokenBean.token` + opcional `jwt`) | Listener del portal, menús legacy, APIs que aún leen cookie/`Auth-Token` / path `…/{token}` |

El login UI (slice Externo/Interno, captcha, no habituales) puede vivir en Angular; detrás hay que **mantener la generación del token SUMA** aunque Keycloak sea el front de autenticación.

## Flujo propuesto

1. Usuario elige **Externo / Interno** (y captcha si aplica).
2. Autenticación en **Keycloak** (realm `login`, client tipo `app-inicio` / portal).
3. Tras OK de Keycloak, el BFF o `b-sso` **emite/renueva el token SUMA** (misma forma que `autenticar-captcha/portal` → `{ token, url, jwt }`), usando identidad Keycloak + `typeUser` EXTERNO|INTERNO.
4. El shell Angular guarda:
   - sesión Keycloak (Bearer),
   - `suma.token` (y cookie `token` si hace falta) para microfrontends / listener legacy.
5. APIs nuevas: Bearer KC. APIs SUMA viejas: token SUMA hasta migrarlas.

## Referencias

- SIGRAT: Keycloak-only + Bearer (sin b-sso en login).
- SIAN: Keycloak principal + resto residual `b-sso` / `Auth-Token` en notificaciones SUMA → patrón más cercano a este portal.
- SSO actual: `POST …/b-sso/rest/autenticar-captcha/portal` + cookie `typeUser`.

## Estado en este repo

- `SsoAuthService`: mock / llamada a `autenticar-captcha` (token SUMA). Es el **ingreso clásico**.
- `KeycloakSessionService` (`keycloak-angular` 14 + `keycloak-js` 21): ingreso con **redirección** a
  Keycloak, activado con `keycloakLogin: true` y `keycloakSumaSession` `'canje'` o `'ninguna'` (con
  `'formulario'`, el modo de `environment.ts` local, no se usa: ver abajo).
  - `APP_INITIALIZER` con `check-sso`, PKCE `S256`, `silent-check-sso.html` en `src/assets/` y **sin**
    interceptor Bearer (el token de Keycloak solo se envía una vez, al canje).
  - Si Keycloak no responde al iniciar, la app arranca igual y `/login` muestra solo el ingreso clásico.
  - `/login`: botón *Ingresar con SSO SUMA* (principal) y *Ingreso clásico* desplegable. Los canales
    OPE2/OPE3/OPE8 (captcha, registro de operadores) siguen solo con el ingreso clásico.
  - `/portal` acepta la sesión Keycloak (`data: { allowKeycloak: true }` en la ruta).
- **Sesión SUMA tras Keycloak** (paso 3 del flujo), según `keycloakSumaSession` en el environment:
  - `'formulario'` (local; **no requiere cambios en b-sso**; `KeycloakDirectLoginService`): el formulario
    de `/login` hace todo y la contraseña se escribe **una sola vez**:
    1. Usuario y contraseña → Keycloak (*direct grant* del cliente `suma-portal-ux`, flujo
       `direct-grant-sso-suma-otp`). El usuario elige el segundo factor: **OTP por correo**
       (`otp_channel=email`) o **aplicación autenticadora / TOTP** (`otp_channel=totp`). Se envían
       también `trusted_device` (UUID en `localStorage`) y, si marcó el checkbox,
       `trusted_device_trust=true`. Si el dispositivo es de confianza, Keycloak omite el 2FA.
    2. Sin dispositivo de confianza: el formulario pide el código (correo: *Reenviar código*; TOTP:
       código de Google Authenticator). Con el código correcto Keycloak emite los tokens
       (`suma_nombreUsuario` / `suma_tipo`) y, si correspondía, registra el dispositivo en b-sso
       (tope 5 / FIFO). Detalle OTP/TOTP: `keycloak-sso-suma-spi/docs/configuracion-provider.md`
       §12.6–12.8; trusted device: `…/contrato-api-sso.md` §5.
    3. Enlace *Configurar autenticador*: modal en la misma vista (QR vía
       `/realms/{realm}/sso-suma-totp/setup|register`), sin Account Console. Si ya tiene TOTP, mensaje
       «Ya tiene configurado el autenticador» y cierre automático a los 10 s.
    4. El portal abre la sesión SUMA con el mismo `autenticar-captcha/portal` del ingreso clásico
       (`SsoAuthService.loginAs`; EXTERNO con operador `ip` y, si aplica, `OPE2`).
    - La sesión SUMA se abre **después** del 2FA. Si b-sso pide captcha, el formulario lo muestra y
      reintenta solo ese paso.
    - La contraseña queda solo en el formulario (memoria) hasta abrir la sesión; luego se borra. El
      refresh token de Keycloak queda en memoria y *Cerrar sesión* cierra también la sesión de Keycloak.
    - No hay página de Keycloak ni cookie de SSO: este ingreso no da SSO con otras aplicaciones.
    - Requiere *Direct access grants*, flujo *Direct grant* con el authenticator SSO, Conditional OTP
      del direct-grant **DISABLED** (el canal lo elige el portal) y `webOrigins` del portal (CORS del
      setup TOTP).
  - `'canje'`: al llegar a `/portal` sin token SUMA, `PortalHomePage` envía el access token a
    `POST {ssoApi}/keycloak/sesion/portal` (`SsoAuthService.exchangeKeycloakToken`) y sigue el camino normal
    (`session.establish`, `credentialPortal`, cookies, watch). Requiere ese endpoint en b-sso (hoy no
    existe); contrato, referencia y pruebas: [`canje-keycloak/`](canje-keycloak/README.md). Si b-sso
    rechaza el canje, el portal muestra solo la identidad de Keycloak con un aviso del motivo.
  - `'ninguna'` (desa/cali/pre/prod mientras no se habilite): solo los datos del ID token
    (`preferred_username`, `name`, `email`, `suma_tipo`, `suma_codigoGerencia`, `suma_codigoUnidad`), sin
    menú.
  - Límite de `'formulario'`: el portal ya no ofrece el ingreso sin código (salvo los canales
    OPE2/OPE3/OPE8), pero `autenticar-captcha` de b-sso sigue aceptando solo usuario y contraseña a
    quien lo llame directamente o use el SSO clásico; exigir el código a todos requiere cerrar ese
    camino en b-sso.
  - *Cerrar sesión* con sesión Keycloak: invalida el token SUMA en b-sso, limpia el storage local y cierra
    la sesión en Keycloak (`post_logout_redirect_uri` → `/login`).

### Cliente Keycloak

Definición en [`keycloak/suma-portal-ux-client.json`](../keycloak/suma-portal-ux-client.json): cliente
público, flujo estándar y *direct access grants* (este último para el modo `'formulario'`), PKCE `S256`
obligatorio, `redirectUris`/`webOrigins` limitados a la URL del portal, mappers `suma_*` en el ID token
(`suma_nombreUsuario` y `suma_tipo` **también en el access token** — sin ellos el portal falla con
*"SSO SUMA no devolvió el usuario SUMA…"*), audiencia `b-sso` en el access token.
El proveedor `sso-suma` del realm debe exponer `nombreUsuario` y `tipo` (`sso.exposed-attributes`).

Con **Keycloak 21.1.2** y `keycloak-js` 21.x **no** se usa el mapper *Nonce backwards compatible* (el
provider no existe en esa versión). Si en el futuro se sube Keycloak a ≥ 25 manteniendo `keycloak-js` 21,
sí hace falta ese mapper; con `keycloak-js` ≥ 24 se puede omitir.

Despliegue productivo: [despliegue-produccion.md](../../documentacion-despliegue/despliegue-produccion.md).

Crear el cliente (con `kcadm.sh` ya autenticado; en la VM de desarrollo ya existe):

```bash
kcadm.sh create clients -r suma -f keycloak/suma-portal-ux-client.json
```

Para otro ambiente: cambiar `keycloak` y `keycloakLogin` en el `environment.*.ts` correspondiente y los
orígenes del cliente (`rootUrl`, `redirectUris`, `webOrigins`, `post.logout.redirect.uris`).
