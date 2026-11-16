# Canje Keycloak → sesión SUMA (b-sso)

Contrato del endpoint que b-sso debe exponer para que el ingreso por Keycloak (usuario/contraseña
SUMA + código enviado al correo) recupere lo que daba el login clásico: token de sesión SUMA,
`credentialPortal` (menú y roles), cookies y `jwt` de los módulos legacy.

El `pom.xml` de [`referencia-java/`](referencia-java/) **no se despliega** con el portal ni con
Keycloak: es el módulo Maven de referencia (Java 8) para que el equipo SSO copie el verificador y el
controller a b-sso. Mapa de encaje:
[`../../Readme-Arquitectura.md`](../../Readme-Arquitectura.md) §3 y el diagrama
[canje-referencia.html](../../.archify/architecture-canje-referencia-20261116-104805/canje-referencia.html).

El portal ya está listo (`keycloakSumaSession: 'canje'` en `src/environments`). Mientras b-sso no
tenga el endpoint se usa `'formulario'`: el formulario del portal autentica con Keycloak (código por
correo) y abre la sesión con `autenticar-captcha` usando la misma contraseña (ver
[`../AUTH-HIBRIDO.md`](../AUTH-HIBRIDO.md)). El canje permite usar la página de Keycloak (SSO entre
aplicaciones, sin que el portal vea la contraseña) y cerrar el ingreso clásico, pero requiere este
cambio en b-sso.

## Flujo

```mermaid
sequenceDiagram
    participant U as Usuario
    participant P as suma-portal-ux
    participant K as Keycloak (realm suma)
    participant B as b-sso
    U->>P: «Ingresar con SSO SUMA»
    P->>K: Authorization Code + PKCE
    K->>U: usuario/contraseña SUMA + código por correo
    K-->>P: access token (aud b-sso, suma_nombreUsuario, suma_tipo)
    P->>B: POST /rest/keycloak/sesion/portal  Authorization: Bearer …
    B->>B: verifica firma, iss, aud, exp, azp, claims
    B->>B: crea la sesión como el login clásico (sin contraseña)
    B-->>P: { token, url, jwt, nombreUsuario, tipo }
    P->>B: GET /rest/credentialPortal/{token}  (igual que hoy)
```

Por qué es seguro abrir la sesión sin contraseña: quien llama ya pasó por Keycloak con la contraseña
SUMA (validada por el proveedor `sso-suma` contra b-sso) y el segundo factor por correo. b-sso no
confía en el portal sino en la firma del realm, y solo acepta tokens emitidos para el cliente del
portal (que no tiene *direct grant*, así que no hay forma de obtener el token salteando el código).

## Endpoint

```
POST /b-sso/rest/keycloak/sesion/{codigo}?operador={operador}
Authorization: Bearer <access token de Keycloak>
(sin cuerpo)
```

| Parámetro | Valores | Uso |
|---|---|---|
| `codigo` | lista blanca, por defecto solo `portal` | Igual que `/autenticar-captcha/{codigo}`: define la `url` del módulo. |
| `operador` | opcional: `ip`, `OPE2`, `OPE3`, `NP` | Solo EXTERNO. Misma regla que el login clásico (`verificarTipoOperador`). Otro valor → 400. |

El portal envía `ip` para EXTERNO y, si la respuesta pide el Registro de Operadores, repite con
`OPE2` (igual que `loginAuto`). INTERNO va sin operador.

## Validaciones obligatorias del token

Todas deben cumplirse; cualquier falla rechaza el canje (fallo cerrado).

1. Encabezado `Authorization: Bearer …`, token de hasta 16 KB.
2. `alg` = `RS256` (se rechazan `none`, `HS256` y cualquier otro: evita la confusión de algoritmos).
3. Firma con la clave del realm: JWKS `{issuer}/protocol/openid-connect/certs` por `kid` (solo
   claves `use=sig`), o clave pública fija configurada. HTTPS con validación de certificados de la
   JVM; sin `trustAll`.
4. `iss` exactamente igual al configurado.
5. `aud` contiene `b-sso` (lo agrega el mapper de audiencia del cliente del portal).
6. `exp` presente y vigente, con tolerancia de reloj de 30 s como máximo (configurable hasta 120 s).
7. `typ` = `Bearer` (se rechazan ID tokens).
8. `azp` dentro de la lista de clientes permitidos (por defecto solo `suma-portal-ux`).
9. `sub` de un usuario del proveedor `sso-suma`: `f:{id del componente}:…`. Sin esto, un administrador
   de Keycloak podría crear un usuario local, cargarle a mano `suma_nombreUsuario` de otra persona y
   abrir su sesión SUMA.
10. `suma_nombreUsuario`: presente, sin espacios al borde ni caracteres de control, hasta 100.
11. `suma_tipo`: `INTERNO` o `EXTERNO`.

Confiar en el realm es confiar en sus administradores: en producción el Keycloak debe ser el
institucional, con administración restringida.

**Usar `suma_nombreUsuario`, no `preferred_username`.** Es el login tal como está en `SGA_AUTH`
(p. ej. `jyampassi@aduana.gob.bo` para un interno, `TRANSALWAYS` para un externo), mientras que
`preferred_username` es el usuario de Keycloak en minúsculas y sin dominio.

## Creación de la sesión

Igual que `SesionServiceImpl.login(codigo, usuario)`, sin `usuario.validate(password)`:

1. `usuarioRepository.getUserbyUserPass(suma_nombreUsuario, suma_tipo)` (solo `HABILITADO`).
   Si no existe → 403.
2. Para EXTERNO con operador distinto de `NP`, `verificarTipoOperador` **antes** de crear la sesión
   (el login clásico lo hace después y deja la sesión creada).
3. Borrar sesiones previas del usuario (mismas excepciones de usuarios de servicio que `login`).
4. Crear `Sesion` (`TokenUtil.getToken()`), guardarla y registrarla en `sessionMap`.
5. `url` = `moduloRepository.findModuloByCode(codigo).getUrl()`.
6. `jwt` = `jwtUtils.getJWTToken(nombreUsuario, token)` (como `login()`; los módulos FRVMR lo usan).

No se llama a GNS ni se toca la contraseña ni el hash almacenado: el canje no crea ni actualiza
usuarios.

## Respuestas

Mismo envoltorio `JsonResult` que el resto de b-sso, con `Cache-Control: no-store`.

| HTTP | Cuerpo | Cuándo |
|---|---|---|
| 200 | `{"success":true,"result":{"token","url","jwt","nombreUsuario","tipo"}}` | Sesión creada. |
| 400 | `{"success":false,"result":"Operador no válido."}` | `operador` fuera de la lista. |
| 401 | `{"success":false,"result":"La sesión de Keycloak no es válida o expiró."}` | Cualquier falla de las validaciones del token. |
| 403 | `{"success":false,"result":"Debe ingresar desde el Registro de Operadores."}` (u otro texto de `verificarTipoOperador`) | Operador no corresponde. |
| 403 | `{"success":false,"result":"No se pudo abrir la sesión SUMA para este usuario."}` | Sin usuario HABILITADO en `SGA_AUTH`, o `codigo` no permitido. |
| 503 | `{"success":false,"result":"Servicio de autenticación no disponible. Intente más tarde."}` | JWKS caído / timeout, o canje deshabilitado. |

El motivo exacto del rechazo va solo al log del servidor (nunca el token). El mensaje 401 es el
mismo para todas las fallas.

## Implementación de referencia

Ya aplicada en el fuente local de b-sso (`sso/backEnd`, rama `feature/canje-keycloak`, sin commit),
que compila completo y pasa estas pruebas; ver `docs/CANJE-KEYCLOAK.md` en ese repositorio.

[`referencia-java/`](referencia-java/) usa las mismas versiones que b-sso (Java 8, `java-jwt`
3.4.0, Jackson 2.8.8, JUnit 4); no agrega dependencias nuevas.

| Archivo | Destino en b-sso |
|---|---|
| `src/main/java/bo/gob/aduana/sga/sso/keycloak/*` | Copiar el paquete tal cual. |
| `integracion-bsso/KeycloakCanjeConfiguration.java` | Mismo paquete `…sso.keycloak`. |
| `integracion-bsso/KeycloakSesionRESTController.java` | `…sso.controller`. |
| `integracion-bsso/keycloak-canje.properties.example` | `/u02/jboss/data/auth/config/keycloak-canje.properties` |

Además, dos cambios en clases existentes:

**`AuthFilter`**: excluir la ruta (el endpoint se autentica con el Bearer, no con `Auth-Token`):

```java
|| request.getRequestURI().startsWith(request.getContextPath() + "/rest/keycloak/sesion/")
```

**`SesionService` / `SesionServiceImpl`**: método nuevo. No modifica `login()`; si prefieren,
pueden extraer el bloque común a un método privado.

```java
// SesionService
TokenBean loginFederado(String codigo, String nombreUsuario, Tipo tipo);

// SesionServiceImpl
private static final Set<String> USUARIOS_SERVICIO = new HashSet<String>(Arrays.asList(
        "nopresencial", "nopresencialdims", "usuarioNoHabitual", "gcadena", "usuarioNoHabitualOCA",
        "BPM-SUMA", "BATCH", "sumapagos", "NHCHARTER", "consultasExternas"));

@Override
public TokenBean loginFederado(String codigo, String nombreUsuario, Tipo tipo) {
    Usuario usuario = usuarioRepository.getUserbyUserPass(nombreUsuario, tipo);
    Modulo modulo = moduloRepository.findModuloByCode(codigo);
    if (usuario == null || modulo == null) {
        return null;
    }
    if (!USUARIOS_SERVICIO.contains(usuario.getNombreUsuario())) {
        for (Sesion previa : sesionRepository.findSesionByUser(usuario.getNombreUsuario())) {
            sessionMap.remove(previa.getToken());
            sesionRepository.delete(previa);
        }
    }
    Sesion session = new Sesion();
    session.setToken(TokenUtil.getToken());
    session.setDesde(new Date());
    session.setEstado("1");
    session.setUsuario(usuario);
    session.setLastRequest(new Date());
    Sesion saveSession = sesionRepository.save(session);
    sessionMap.put(session.getToken(), (SessionDTO) utilTransport.convert(saveSession, SessionDTO.class));
    logger.info("El usuario " + usuario.getNombreUsuario() + " entro al sistema por Keycloak.");
    return new TokenBean(session.getToken(), modulo.getUrl());
}
```

Si el portal se sirve desde otro origen que b-sso, el `CORSFilter` debe permitir el encabezado
`Authorization` en `/rest/keycloak/sesion/*`.

### Pruebas incluidas

```bash
cd referencia-java && mvn test
```

32 pruebas: token válido, margen de reloj, expirado, sin `exp`, otro `iss`, sin `aud` `b-sso`,
cliente no permitido, usuario local de Keycloak o de otro proveedor, ID token, firma de otra clave, `HS256` firmado con la clave pública, claims
ausentes o con caracteres de control, tipo inválido, encabezado sin `Bearer`, token mal formado o
demasiado largo; JWKS con caché por `kid`, clave de cifrado ignorada, rotación, `kid` inventado sin
consultas repetidas, error 500, timeout y respuesta no JSON (fallo cerrado), `http` rechazado salvo
permiso explícito.

`KeycloakRealTokenTest` (omitida por defecto) verifica un token real del realm; ver su Javadoc.
Se ejecutó contra el Keycloak de la VM de desarrollo con un usuario INTERNO y uno EXTERNO.

## Configuración en Keycloak

Ya aplicada en la VM de desarrollo y reflejada en `keycloak/suma-portal-ux-client.json`:

- Proveedor `sso-suma`: `sso.exposed-attributes` incluye `nombreUsuario` (además de `tipo`,
  `codigoGerencia`, `codigoUnidad`).
- Cliente `suma-portal-ux`: mappers `suma_nombreUsuario` y `suma_tipo` en el access token y
  `audience b-sso` (`oidc-audience-mapper`, `included.custom.audience=b-sso`).

## Desarrollo local

- El portal local apunta al Keycloak de la VM (`http://localhost:8888`), cuyo `iss` es
  `http://localhost:8888/realms/suma`. suma-dev no alcanza ese JWKS: para probar contra suma-dev
  hay que usar `keycloak.canje.public-key` con la clave del realm de la VM, o un Keycloak
  publicado que b-sso sí alcance.
- `keycloak.canje.allow-http=true` solo para un JWKS por `http` en desarrollo.

## Consideraciones

- **Reuso del token**: el access token es *bearer* y dura 5 minutos; quien lo tenga puede canjearlo.
  Cada canje borra las sesiones previas del usuario (igual que el login clásico). Si se requiere uso
  único, b-sso puede guardar el `jti` hasta su `exp` y rechazar repetidos.
- **Cierre de sesión**: el portal invalida el token SUMA (`autenticar/logout/{token}`) y luego cierra
  la sesión de Keycloak. Si la sesión SUMA expira mientras la de Keycloak sigue viva, «Ingresar con
  SSO SUMA» vuelve a canjear sin pedir otra vez contraseña ni código (SSO de Keycloak).
- **Producción**: `keycloakSumaSession` está en `'ninguna'` en desa/cali/pre/prod; pasar a `'canje'`
  solo cuando b-sso publique el endpoint en ese ambiente.
