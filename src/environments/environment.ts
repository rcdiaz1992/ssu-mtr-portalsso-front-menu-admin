export const environment = {
  production: false,
  environmentName: 'local',
  /** false = login contra b-sso. En local la URL es relativa y proxy.conf.json la manda a suma-dev. */
  useMockAuth: false,
  api: 'http://desa-servicios.aduana.gob.bo',
  ssoApi: '/b-sso/rest',
  /**
   * Vacío en local: las URLs del menú quedan en el mismo origen (proxy → suma-dev).
   * Así el listener OCE guarda token/cookies como en el portal real.
   */
  hostIp: '',
  /**
   * Temporal: salida Charter → portal SUMA legacy (#/home).
   * Local apunta a suma-dev (mismo backend del proxy).
   */
  legacyPortalHome: 'https://suma-dev.aduana.gob.bo/portal/index.html#/home',
  /**
   * true = /login ofrece el ingreso con Keycloak (botón principal) y deja el login clásico de b-sso
   * como alternativa. Local: Keycloak de desarrollo (desa-login, realm suma-auth).
   * L - como alternativa. Local: Keycloak de la VM (`localhost:8888`, realm `suma`) — ver vitualMachine.txt.
   */
  keycloakLogin: true,
  /**
   * Cómo se combina el ingreso con Keycloak con la sesión SUMA de b-sso (menú, roles, módulos):
   * - 'formulario': el formulario de /login envía usuario y contraseña a Keycloak (direct grant con
   *   código por correo) y, con el código verificado, abre la sesión con autenticar-captcha como el
   *   ingreso clásico. La contraseña se escribe una sola vez. No requiere cambios en b-sso.
   * - 'canje': botón que redirige a la página de Keycloak y luego canjea el access token
   *   (POST {ssoApi}/keycloak/sesion/portal, ver docs/canje-keycloak); requiere ese endpoint en b-sso.
   * - 'ninguna': botón que redirige a Keycloak; solo la identidad, sin menú.
   */
  keycloakSumaSession: 'formulario',
  keycloak: {
    url: 'https://desa-login.aduana.gob.bo',
    // url: 'http://localhost:8888',
    realm: 'suma-auth',
    // realm: 'suma',
    clientId: 'suma-portal-ux',
  },
  /** Clave para ofuscar deep-links del hub (/hub/p/:token). */
  linkCryptoKey: 'suma-portal-link-v1',
};
