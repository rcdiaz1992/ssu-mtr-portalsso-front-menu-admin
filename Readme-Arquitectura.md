### Documentación de los componentes

Cómo autentica el **portal SUMA** (`suma-portal-ux-master`) en el modo activo de desarrollo
(`keycloakSumaSession: 'formulario'`): Keycloak valida usuario, contraseña y código del correo; b-sso
abre la sesión SUMA (menú, roles, módulos) **sin cambios** en su código.

Detalle operativo y de despliegue: [`docs/AUTH-HIBRIDO.md`](docs/AUTH-HIBRIDO.md),
[`../documentacion-despliegue/Readme.md`](../documentacion-despliegue/Readme.md).

---

## 1. Idea en una frase

El formulario de `/login` autentica **una sola vez** contra Keycloak (contraseña + código por correo) y,
con la identidad ya verificada (`suma_nombreUsuario`, `suma_tipo`), pide a b-sso el mismo token de sesión
que el ingreso clásico (`autenticar-captcha/portal`).

```text
Usuario  →  LoginPage  →  Keycloak (SPI sso-suma + OTP correo)
                     ↘  SsoAuthService  →  b-sso  →  token SUMA
                     ↘  SumaSession + PortalHome  →  menú (credentialPortal)
```

---

## 2. Diagramas interactivos

Abrir en el navegador (temas claro/oscuro, exportación SVG/PNG desde el visor):

| Diagrama | Qué muestra | Archivo |
|---|---|---|
| **Auth interna (mapa)** | Portal + SPI + OTP + b-sso + dónde cuelga el canje | [`.archify/architecture-auth-interna-20261116-104805/auth-interna.html`](.archify/architecture-auth-interna-20261116-104805/auth-interna.html) |
| **Auth interna (secuencia)** | Clave → SPI → OTP correo → autenticar-captcha → menú | [`.archify/sequence-auth-interna-20261116-104805/auth-interna.html`](.archify/sequence-auth-interna-20261116-104805/auth-interna.html) |
| **Referencia canje (`pom.xml`)** | Qué compila ese Maven y cómo se copiaría a b-sso | [`.archify/architecture-canje-referencia-20261116-104805/canje-referencia.html`](.archify/architecture-canje-referencia-20261116-104805/canje-referencia.html) |
| Componentes del portal | Solo la capa Angular | [`.archify/architecture-auth-componentes-20261116-102317/auth-componentes.html`](.archify/architecture-auth-componentes-20261116-102317/auth-componentes.html) |
| Secuencia portal (`formulario`) | Vista desde LoginPage / servicios | [`.archify/sequence-auth-formulario-20261116-102317/auth-formulario.html`](.archify/sequence-auth-formulario-20261116-102317/auth-formulario.html) |

Vista rápida (Mermaid) del mismo flujo:

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuario
  participant L as LoginPage
  participant D as KeycloakDirectLogin
  participant K as Keycloak (realm suma)
  participant M as Correo
  participant S as SsoAuthService
  participant B as b-sso

  U->>L: usuario + contraseña
  L->>D: submitCredentials
  D->>K: POST /token (password grant)
  K->>M: envía código OTP
  K-->>D: 401 sso_suma_email_otp_required
  M-->>U: correo con código
  U->>L: código
  L->>D: verifyCode
  D->>K: POST /token + email_otp
  K-->>D: access/refresh + claims suma_*
  L->>S: loginAs(nombreUsuario, tipo, contraseña)
  S->>B: POST autenticar-captcha/portal
  B-->>S: TokenBean { token, jwt }
  L-->>U: /portal (establish + credentialPortal)
```

---

## 3. Dónde encaja `docs/canje-keycloak/referencia-java/pom.xml`

**No forma parte del login que corre hoy.** Es un proyecto Maven de **referencia** para el equipo
SSO: mismas versiones que b-sso (Java 8, java-jwt 3.4.0, Jackson 2.8.8, JUnit 4) para desarrollar y
probar el **canje** Keycloak → sesión SUMA sin montar todo b-sso.

```text
HOY (formulario)                         FUTURO (canje, si b-sso lo adopta)
───────────────                          ──────────────────────────────────
Portal → Keycloak (SPI+OTP)              Portal → página Keycloak (SPI+OTP)
      → b-sso autenticar-captcha               → POST /keycloak/sesion (Bearer)
        (contraseña otra vez a b-sso)            ↑ código de referencia-java
                                                 (pom.xml + KeycloakTokenVerifier
                                                  + KeycloakSesionRESTController)
```

| Pieza del pom | Destino previsto en b-sso |
|---|---|
| `src/main/java/.../keycloak/*` | Paquete de verificación del access token (JWKS, claims, `sub` federado) |
| `integracion-bsso/KeycloakSesionRESTController.java` | Endpoint `POST /rest/keycloak/sesion/{codigo}` |
| `integracion-bsso/KeycloakCanjeConfiguration.java` | Propiedades (`issuer`, `audience`, `component-id`, …) |
| Tests JUnit | Suite ejecutable con `mvn test` en el módulo de referencia |

Contrato y pasos de integración: [`docs/canje-keycloak/README.md`](docs/canje-keycloak/README.md).
Diagrama dedicado: [canje-referencia.html](.archify/architecture-canje-referencia-20261116-104805/canje-referencia.html).

Mientras b-sso no publique ese endpoint, el portal usa `'formulario'` y **no importa** ese JAR.

---

## 4. Dos capas de sesión

| Capa | Quién la emite | Qué aporta al portal |
|---|---|---|
| **Keycloak** | Realm `suma`, cliente `suma-portal-ux` | Identidad federada SUMA, código por correo, claims `suma_nombreUsuario` y `suma_tipo` |
| **Sesión SUMA** | b-sso (`TokenBean`) | Menú, roles, cookies legacy, `jwt` de módulos embebidos |

Sin la sesión SUMA no hay menú ni módulos, aunque Keycloak haya autenticado al usuario.

---

## 5. Componentes del portal

| Componente | Archivo | Responsabilidad |
|---|---|---|
| **Environment** | `src/environments/environment*.ts` | `keycloakLogin`, `keycloakSumaSession` (`formulario` \| `canje` \| `ninguna`), URL de Keycloak y `ssoApi` |
| **LoginPage** | `src/app/pages/login/login.page.ts` (+ `.html`) | UI en dos pasos (`credenciales` → `codigo`); orquesta Keycloak y luego b-sso |
| **KeycloakDirectLoginService** | `src/app/services/keycloak-direct-login.service.ts` | Direct grant: `submitCredentials`, `verifyCode`, `resendCode`, `logout` (refresh token solo en memoria) |
| **KeycloakSessionService** | `src/app/services/keycloak-session.service.ts` | Redirección a la página de Keycloak (modos `canje` / `ninguna`); **desactivado** en `formulario` |
| **SsoAuthService** | `src/app/services/sso-auth.service.ts` | `login` / `loginAs` → `autenticar-captcha/portal`; `credentialPortal`; `exchangeKeycloakToken` (canje, opcional) |
| **SumaSessionService** | `src/app/services/suma-session.service.ts` | Guarda token SUMA, cookies, vigilancia de sesión, logout |
| **PortalHomePage** | `src/app/pages/portal-home/portal-home.page.ts` | Carga menú con `credentialPortal`; en `canje` canjea el access token; cierra también Keycloak al salir |
| **SumaAuthGuard** | `src/app/guards/suma-auth.guard.ts` | Exige token SUMA; rutas con `allowKeycloak` aceptan solo identidad KC |
| **Cliente OIDC** | `keycloak/suma-portal-ux-client.json` | Público, PKCE, *direct access grants*, mappers `suma_*`, audiencia `b-sso`, CORS `webOrigins` |

### Fuera del repo del portal (pero en el camino)

| Pieza | Dónde | Rol |
|---|---|---|
| SPI `sso-suma` | `keycloak-sso-suma-spi` | Federar usuarios SUMA y validar contraseña vía REST |
| `sso-suma-email-otp-direct-grant` | mismo JAR | Segundo factor en el flujo *direct grant* del realm |
| b-sso | suma-dev / producción | Emite la sesión SUMA; **no se modifica** en este diseño |
| Correo | Mailpit (dev) / SMTP institucional | Entrega del código |

---

## 6. Flujo `formulario` (paso a paso)

1. **Credenciales.** El usuario escribe usuario y contraseña en `/login`. `LoginPage` llama
   `KeycloakDirectLoginService.submitCredentials`.
2. **Keycloak.** `POST {keycloak}/realms/suma/protocol/openid-connect/token` con
   `grant_type=password` y `client_id=suma-portal-ux`. El flujo `direct-grant-sso-suma-otp`
   valida la contraseña (SPI) y envía el código al correo.
3. **Reto OTP.** Sin `email_otp`, Keycloak responde `401` con
   `error=sso_suma_email_otp_required` (`masked_email`, `code_length`, `ttl_seconds`). El formulario
   pasa al paso `codigo`.
4. **Código.** El usuario escribe el código; `verifyCode` reenvía el mismo POST con `email_otp`.
   Keycloak emite tokens; el portal lee `suma_nombreUsuario` y `suma_tipo` del access token.
5. **Sesión SUMA.** `SsoAuthService.loginAs` llama a b-sso con ese usuario/tipo y **la misma
   contraseña** (`autenticar-captcha/portal`). EXTERNO: operador `ip` y, si b-sso deriva al Registro
   de Operadores, `OPE2` (puede pedir captcha).
6. **Portal.** `SumaSessionService.establish` guarda el token; navegación a `/portal`;
   `credentialPortal/{token}` carga menú y roles.

b-sso se llama **después** del código: sin segundo factor no se abre (ni se invalidan) sesiones SUMA.

---

## 7. Modos `keycloakSumaSession`

| Valor | UI de ingreso | Cómo se obtiene la sesión SUMA |
|---|---|---|
| `'formulario'` (local) | Formulario del portal | Contraseña una vez + OTP Keycloak → `autenticar-captcha` |
| `'canje'` | Botón → página de Keycloak | `POST {ssoApi}/keycloak/sesion/portal` (endpoint **aún no** en b-sso) |
| `'ninguna'` (desa/cali/pre/prod hoy) | Botón → página de Keycloak | No se pide; solo identidad, sin menú |

Los canales `?canal=OPE2|OPE3|OPE8` siguen con el ingreso clásico de b-sso.

---

## 8. Cierre de sesión

En `PortalHomePage.logout`:

1. `KeycloakDirectLoginService.logout()` (revoca el refresh token de Keycloak, si existe).
2. Si hay sesión por redirección (`KeycloakSessionService`): invalida el token SUMA en b-sso y cierra
   Keycloak con redirección a `/login`.
3. Si solo hay sesión SUMA: `SumaSessionService.logout`.

---

## 9. Decisiones y límites

- **Una sola contraseña** en el portal: el usuario no confirma otra vez tras Keycloak.
- **El portal ve la contraseña** (igual que el login clásico). Solo vive en el formulario hasta
  `establish`; el refresh token de Keycloak queda en memoria del servicio.
- **Sin SSO entre aplicaciones** en modo `formulario` (no hay cookie de sesión de Keycloak en el
  navegador). El modo `canje` sí usaría la página de Keycloak.
- **b-sso sin cambios:** `autenticar-captcha` sigue aceptando usuario+contraseña a quien lo llame
  directo; exigir el código a *todos* implica cerrar ese camino en b-sso o usar el canje.
- **Direct grant del realm** debe ser `direct-grant-sso-suma-otp`; si no, cualquier cliente con
  *Direct access grants* (incluido `admin-cli`) emitiría tokens sin código.

---

## 10. Dónde mirar en el código

| Pregunta | Empezar por |
|---|---|
| ¿Cuándo se activa el formulario con OTP? | `KeycloakDirectLoginService.enabled` + `environment.keycloakSumaSession` |
| ¿Cómo se pide el código? | `LoginPage.submitDirect` → `submitCredentials` / `verifyCode` |
| ¿Cómo se abre el menú? | `loginAs` → `establish` → `PortalHomePage.startSumaSession` → `credentialPortal` |
| ¿Qué claims exige el portal? | `accept()` en `keycloak-direct-login.service.ts` (`suma_nombreUsuario`, `suma_tipo`) |
| ¿Cómo está el cliente OIDC? | `keycloak/suma-portal-ux-client.json` |
| ¿Contrato del canje (futuro)? | `docs/canje-keycloak/README.md` |
