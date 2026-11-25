import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { UserKind } from './sso-auth.service';

/** Keycloak validó usuario y contraseña y espera el código enviado al correo. */
export interface EmailCodeChallenge {
  maskedEmail: string;
  codeLength: number;
  ttlSeconds: number;
  /** false = ya había un código vigente y no se envió otro. */
  sent: boolean;
}

/** Identidad SUMA del usuario autenticado, tomada del access token de Keycloak. */
export interface KeycloakDirectIdentity {
  /** suma_nombreUsuario: login tal como está en SGA_AUTH. */
  nombreUsuario: string;
  tipo: UserKind;
}

export type CredentialsResult =
  | { kind: 'code'; challenge: EmailCodeChallenge }
  | { kind: 'ok'; identity: KeycloakDirectIdentity };

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
}

/**
 * Ingreso con el formulario del portal contra Keycloak (direct grant del cliente suma-portal-ux, flujo
 * direct-grant-sso-suma-otp): usuario y contraseña SUMA y luego el código enviado al correo.
 *
 * Keycloak no guarda la sesión del navegador (no hay SSO con otras aplicaciones). El refresh token
 * queda solo en memoria, para cerrar la sesión de Keycloak al salir del portal.
 */
@Injectable({ providedIn: 'root' })
export class KeycloakDirectLoginService {
  readonly enabled =
    environment.keycloakLogin === true && environment.keycloakSumaSession === 'formulario';
  private refreshToken = '';

  constructor(private http: HttpClient) {}

  private get oidc(): string {
    const { url, realm } = environment.keycloak;
    return `${url}/realms/${encodeURIComponent(realm)}/protocol/openid-connect`;
  }

  /**
   * Paso 1: valida usuario y contraseña.
   * Si el dispositivo ya es de confianza, Keycloak emite tokens sin OTP; si no, envía el código al correo.
   */
  submitCredentials(
    username: string,
    password: string,
    email: string,
    opts?: { trustedDevice?: string; trustDevice?: boolean }
  ): Observable<CredentialsResult> {
    return this.token(username, password, email, this.deviceFields(opts)).pipe(
      map((res): CredentialsResult => ({ kind: 'ok', identity: this.accept(res) })),
      catchError((err: HttpErrorResponse) => {
        const challenge = this.challengeFrom(err);
        return challenge ? of({ kind: 'code', challenge } as CredentialsResult) : throwError(() => this.toError(err));
      })
    );
  }

  /** Pide otro código (respeta la espera y el límite de envíos configurados en Keycloak). */
  resendCode(
    username: string,
    password: string,
    email: string,
    opts?: { trustedDevice?: string }
  ): Observable<EmailCodeChallenge> {
    return this.token(username, password, email, {
      email_otp_resend: 'true',
      ...this.deviceFields(opts),
    }).pipe(
      map(() => {
        throw new Error('Respuesta inesperada de SSO SUMA');
      }),
      catchError((err: HttpErrorResponse) => {
        const challenge = this.challengeFrom(err);
        return challenge ? of(challenge) : throwError(() => this.toError(err));
      })
    );
  }

  /** Paso 2: con el código correcto Keycloak emite los tokens; opcionalmente registra el dispositivo. */
  verifyCode(
    username: string,
    password: string,
    code: string,
    email: string,
    opts?: { trustedDevice?: string; trustDevice?: boolean }
  ): Observable<KeycloakDirectIdentity> {
    return this.token(username, password, email, {
      email_otp: code.replace(/\s/g, ''),
      ...this.deviceFields(opts),
    }).pipe(
      map((res) => this.accept(res)),
      catchError((err) => throwError(() => (err instanceof HttpErrorResponse ? this.toError(err) : err)))
    );
  }

  private deviceFields(opts?: { trustedDevice?: string; trustDevice?: boolean }): Record<string, string> {
    const fields: Record<string, string> = {};
    const device = (opts?.trustedDevice || '').trim();
    if (device) {
      fields['trusted_device'] = device;
    }
    if (opts?.trustDevice) {
      fields['trusted_device_trust'] = 'true';
    }
    return fields;
  }

  /** Cierra la sesión de Keycloak de este ingreso (si la hay). Nunca falla. */
  logout(): Observable<void> {
    const refreshToken = this.refreshToken;
    this.refreshToken = '';
    if (!refreshToken) return of(undefined);
    return this.form('logout', { client_id: environment.keycloak.clientId, refresh_token: refreshToken })
      .pipe(
        map(() => undefined),
        catchError(() => of(undefined))
      );
  }

  /** URLSearchParams y no HttpParams: HttpParams deja '+' sin codificar y el servidor lo lee como espacio. */
  private token(
    username: string,
    password: string,
    email: string,
    extra: Record<string, string>
  ): Observable<TokenResponse> {
    return this.form<TokenResponse>('token', {
      grant_type: 'password',
      client_id: environment.keycloak.clientId,
      scope: 'openid',
      username: username.trim(),
      password,
      email: (email || '').trim(),
      ...extra,
    });
  }

  private form<T>(endpoint: string, fields: Record<string, string>): Observable<T> {
    return this.http.post<T>(`${this.oidc}/${endpoint}`, new URLSearchParams(fields).toString(), {
      headers: new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
    });
  }

  private accept(res: TokenResponse): KeycloakDirectIdentity {
    const claims = decodeJwtPayload(res.access_token);
    const nombreUsuario = typeof claims['suma_nombreUsuario'] === 'string' ? claims['suma_nombreUsuario'] : '';
    const tipo = claims['suma_tipo'];
    this.refreshToken = res.refresh_token || '';
    if (!nombreUsuario || (tipo !== 'INTERNO' && tipo !== 'EXTERNO')) {
      throw new Error('SSO SUMA no devolvió el usuario SUMA (suma_nombreUsuario / suma_tipo).');
    }
    return { nombreUsuario, tipo };
  }

  private challengeFrom(err: HttpErrorResponse): EmailCodeChallenge | null {
    const body = err?.error;
    if (err?.status !== 401 || body?.error !== 'sso_suma_email_otp_required') return null;
    return {
      maskedEmail: String(body.masked_email || ''),
      codeLength: Number(body.code_length) || 6,
      ttlSeconds: Number(body.ttl_seconds) || 300,
      sent: body.code_sent === true,
    };
  }

  private toError(err: HttpErrorResponse): Error {
    const body = err?.error || {};
    if (!err?.status) return new Error('El servicio SSO SUMA no responde. Intente más tarde.');
    const code = String(body.error || '').trim();
    const description = String(body.error_description || '').trim();
    // autenticar-email devuelve un texto (correo no registrado, cambio de clave...).
    // Keycloak 21 a veces lo deja en error_description y a veces lo pone en error.
    if (code === 'invalid_grant' && description && !/invalid user credentials/i.test(description)) {
      return new Error(description);
    }
    if (/\s/.test(code)) {
      return new Error(code);
    }
    switch (body.error) {
      case 'sso_suma_email_otp_invalid':
        return new Error('Código incorrecto.');
      case 'sso_suma_email_otp_too_many_attempts':
        return new Error('Demasiados intentos con ese código. Pida otro.');
      case 'sso_suma_email_otp_expired':
        return new Error('El código venció. Pida otro.');
      case 'sso_suma_email_otp_resend_too_soon':
        return new Error(`Espere ${Number(body.retry_after_seconds) || 60} s para pedir otro código.`);
      case 'sso_suma_email_otp_send_limit':
        return new Error('Se alcanzó el límite de códigos enviados. Intente más tarde.');
      case 'sso_suma_email_otp_send_failed':
        return new Error('No se pudo enviar el código a su correo. Intente más tarde.');
      case 'sso_suma_email_otp_no_email':
        return new Error('Su usuario no tiene un correo registrado para recibir el código.');
      case 'invalid_grant':
        return new Error(
          /credentials/i.test(String(body.error_description || ''))
            ? 'Usuario o contraseña incorrectos.'
            : 'No se pudo iniciar sesión con este usuario.'
        );
      case 'unauthorized_client':
        return new Error('El ingreso SSO SUMA no está habilitado para el portal.');
      default:
        return new Error(`SSO SUMA rechazó el ingreso (HTTP ${err.status}).`);
    }
  }
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  try {
    const part = (jwt || '').split('.')[1] || '';
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const json = decodeURIComponent(
      Array.from(atob(base64), (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
    );
    return JSON.parse(json);
  } catch {
    return {};
  }
}
