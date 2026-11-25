import { Injectable } from '@angular/core';
import { KeycloakService } from 'keycloak-angular';
import { environment } from 'src/environments/environment';

const BUILT_IN_ROLES = /^(default-roles-.*|offline_access|uma_authorization)$/;

/** Datos del usuario tomados del ID token de Keycloak (realm con el proveedor sso-suma). */
export interface KeycloakUser {
  usuario: string;
  nombre: string;
  correo: string;
  /** suma_tipo: INTERNO | EXTERNO. */
  tipo: string;
  gerencia: string;
  unidad: string;
  roles: string[];
}

/**
 * Ingreso con redirección a la página de Keycloak (Authorization Code + PKCE S256, cliente público).
 * Se usa con `keycloakSumaSession` 'canje' o 'ninguna'; con 'formulario' el ingreso va por
 * KeycloakDirectLoginService y este servicio queda desactivado.
 *
 * Keycloak aporta la identidad (usuario/contraseña SUMA + código por correo). Con 'canje' el token
 * de sesión SUMA (menú, roles, módulos legacy) se obtiene canjeando el access token en b-sso
 * (SsoAuthService.exchangeKeycloakToken); el token de Keycloak no se adjunta a ninguna otra petición.
 */
@Injectable({ providedIn: 'root' })
export class KeycloakSessionService {
  readonly enabled =
    environment.keycloakLogin === true &&
    (environment.keycloakSumaSession === 'canje' || environment.keycloakSumaSession === 'ninguna');
  readonly sumaExchange = this.enabled && environment.keycloakSumaSession === 'canje';
  private ready = false;

  constructor(private keycloak: KeycloakService) {}

  /** APP_INITIALIZER. Si Keycloak no responde, la app arranca igual con el login clásico. */
  init(): Promise<boolean> {
    if (!this.enabled) return Promise.resolve(false);
    const { url, realm, clientId } = environment.keycloak;
    return this.keycloak
      .init({
        config: { url, realm, clientId },
        initOptions: {
          onLoad: 'check-sso',
          pkceMethod: 'S256',
          checkLoginIframe: false,
          silentCheckSsoRedirectUri: `${window.location.origin}/assets/silent-check-sso.html`,
        },
        enableBearerInterceptor: false,
        loadUserProfileAtStartUp: false,
      })
      .then(() => {
        this.ready = true;
        // keycloak-js 21 no reconoce el parámetro iss (RFC 9207) que Keycloak 26 agrega al retorno.
        if (/^#iss=[^&]*$/.test(window.location.hash)) {
          history.replaceState(history.state, '', window.location.pathname + window.location.search);
        }
        return true;
      })
      .catch((err: unknown) => {
        console.warn('Keycloak no disponible; queda solo el login clásico.', err);
        this.ready = false;
        return false;
      });
  }

  /** true si Keycloak respondió al iniciar la app (se puede ofrecer el botón de ingreso). */
  get available(): boolean {
    return this.enabled && this.ready;
  }

  isLoggedIn(): boolean {
    return this.available && !!this.keycloak.getKeycloakInstance().authenticated;
  }

  login(redirectPath = '/portal'): Promise<void> {
    return this.keycloak.login({ redirectUri: window.location.origin + redirectPath });
  }

  logout(): Promise<void> {
    return this.keycloak.logout(window.location.origin + '/login');
  }

  /** Access token con al menos 30 s de vigencia (lo renueva con el refresh token si hace falta). */
  async accessToken(): Promise<string> {
    await this.keycloak.updateToken(30);
    const token = this.keycloak.getKeycloakInstance().token;
    if (!token) throw new Error('La sesión de Keycloak no tiene access token');
    return token;
  }

  user(): KeycloakUser | null {
    if (!this.isLoggedIn()) return null;
    const kc = this.keycloak.getKeycloakInstance();
    const id = (kc.idTokenParsed || {}) as Record<string, unknown>;
    const text = (key: string) => (typeof id[key] === 'string' ? (id[key] as string) : '');
    return {
      usuario: text('preferred_username'),
      nombre: text('name'),
      correo: text('email'),
      tipo: text('suma_tipo'),
      gerencia: text('suma_codigoGerencia'),
      unidad: text('suma_codigoUnidad'),
      roles: (kc.tokenParsed?.realm_access?.roles ?? []).filter(
        (r: string) => !BUILT_IN_ROLES.test(r)
      ),
    };
  }
}
