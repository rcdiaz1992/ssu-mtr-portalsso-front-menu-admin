import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import { UserKind } from './sso-auth.service';

/** Canal de segundo factor en direct grant. */
export type OtpChannel = 'email' | 'totp';

/** Keycloak validó usuario y contraseña y espera el código (correo o app). */
export interface EmailCodeChallenge {
  channel: OtpChannel;
  maskedEmail: string;
  codeLength: number;
  ttlSeconds: number;
  /** false = ya había un código vigente y no se envió otro (solo email). */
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

/** Datos para mostrar el QR de Google Authenticator en el portal (sin Account Console). */
export interface TotpSetupChallenge {
  secret: string;
  secretEncoded: string;
  otpauthUri: string;
  /** PNG en Base64 (sin prefijo data:). */
  qrCode: string;
  digits: number;
  period: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
}

/**
 * Ingreso con el formulario del portal contra Keycloak (direct grant del cliente suma-portal-ux, flujo
 * direct-grant-sso-suma-otp): usuario y contraseña SUMA y luego OTP por correo o TOTP (app).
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

  private get totpApi(): string {
    const { url, realm } = environment.keycloak;
    return `${url}/realms/${encodeURIComponent(realm)}/sso-suma-totp`;
  }

  /**
   * Inicia el enrolamiento TOTP en el portal: valida usuario/contraseña y devuelve secreto + QR.
   * No abre la Account Console de Keycloak.
   */
  beginTotpSetup(username: string, password: string): Observable<TotpSetupChallenge> {
    return this.formUrlEncoded(`${this.totpApi}/setup`, {
      username: username.trim(),
      password,
      client_id: environment.keycloak.clientId,
    }).pipe(
      map((body: any): TotpSetupChallenge => ({
        secret: String(body.secret || ''),
        secretEncoded: String(body.secret_encoded || ''),
        otpauthUri: String(body.otpauth_uri || ''),
        qrCode: String(body.qr_code || ''),
        digits: Number(body.digits) || 6,
        period: Number(body.period) || 30,
      })),
      catchError((err) => throwError(() => (err instanceof HttpErrorResponse ? this.toTotpSetupError(err) : err)))
    );
  }

  /** Confirma el primer código de la app y guarda la credencial TOTP en Keycloak. */
  confirmTotpSetup(
    username: string,
    password: string,
    secret: string,
    code: string
  ): Observable<void> {
    return this.formUrlEncoded(`${this.totpApi}/register`, {
      username: username.trim(),
      password,
      secret,
      totp: code.replace(/\s/g, ''),
      device_label: 'Google Authenticator',
      client_id: environment.keycloak.clientId,
    }).pipe(
      map(() => undefined),
      catchError((err) => throwError(() => (err instanceof HttpErrorResponse ? this.toTotpSetupError(err) : err)))
    );
  }

  private formUrlEncoded(url: string, fields: Record<string, string>): Observable<any> {
    return this.http.post(url, new URLSearchParams(fields).toString(), {
      headers: new HttpHeaders({ 'Content-Type': 'application/x-www-form-urlencoded' }),
    });
  }

  private toTotpSetupError(err: HttpErrorResponse): Error {
    const body = err?.error || {};
    if (!err?.status) return new Error('El servicio SSO SUMA no responde. Intente más tarde.');
    switch (body.error) {
      case 'sso_suma_totp_invalid_credentials':
        return new Error('Usuario o contraseña incorrectos.');
      case 'sso_suma_totp_already_configured':
        return new Error('Este usuario ya tiene un autenticador configurado. Use el código de la app para ingresar.');
      case 'sso_suma_totp_invalid':
        return new Error('Código incorrecto. Espere el siguiente código en la app e intente de nuevo.');
      case 'sso_suma_totp_setup_missing':
        return new Error('Complete el código de la aplicación autenticadora.');
      default:
        return new Error(String(body.error_description || `No se pudo configurar el autenticador (HTTP ${err.status}).`));
    }
  }

  /**
   * Paso 1: valida usuario y contraseña.
   * Si el dispositivo ya es de confianza, Keycloak emite tokens sin OTP; si no, pide código del canal.
   */
  submitCredentials(
    username: string,
    password: string,
    email: string,
    opts?: { trustedDevice?: string; trustDevice?: boolean; channel?: OtpChannel }
  ): Observable<CredentialsResult> {
    const channel = opts?.channel || 'email';
    return this.token(username, password, email, {
      otp_channel: channel,
      ...this.deviceFields(opts),
    }).pipe(
      map((res): CredentialsResult => ({ kind: 'ok', identity: this.accept(res) })),
      catchError((err: HttpErrorResponse) => {
        const challenge = this.challengeFrom(err);
        return challenge ? of({ kind: 'code', challenge } as CredentialsResult) : throwError(() => this.toError(err));
      })
    );
  }

  /** Pide otro código por correo (respeta la espera y el límite de envíos configurados en Keycloak). */
  resendCode(
    username: string,
    password: string,
    email: string,
    opts?: { trustedDevice?: string }
  ): Observable<EmailCodeChallenge> {
    return this.token(username, password, email, {
      otp_channel: 'email',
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
    opts?: { trustedDevice?: string; trustDevice?: boolean; channel?: OtpChannel }
  ): Observable<KeycloakDirectIdentity> {
    const channel = opts?.channel || 'email';
    const digits = code.replace(/\s/g, '');
    const extra: Record<string, string> = {
      otp_channel: channel,
      ...this.deviceFields(opts),
    };
    if (channel === 'totp') {
      extra['totp'] = digits;
    } else {
      extra['email_otp'] = digits;
    }
    return this.token(username, password, email, extra).pipe(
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
    if (err?.status !== 401) return null;
    if (body?.error === 'sso_suma_email_otp_required') {
      return {
        channel: 'email',
        maskedEmail: String(body.masked_email || ''),
        codeLength: Number(body.code_length) || 6,
        ttlSeconds: Number(body.ttl_seconds) || 300,
        sent: body.code_sent === true,
      };
    }
    if (body?.error === 'sso_suma_totp_required') {
      return {
        channel: 'totp',
        maskedEmail: '',
        codeLength: Number(body.code_length) || 6,
        ttlSeconds: 30,
        sent: false,
      };
    }
    return null;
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
      case 'sso_suma_totp_invalid':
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
      case 'sso_suma_totp_not_configured':
        return new Error(
          'Aún no configuró Google Authenticator. Use el enlace «Configurar autenticador» para registrar el QR.'
        );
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
