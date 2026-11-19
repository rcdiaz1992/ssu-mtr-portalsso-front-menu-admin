import { Component, OnInit } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import {
  EmailCodeChallenge,
  KeycloakDirectIdentity,
  KeycloakDirectLoginService,
} from '../../services/keycloak-direct-login.service';
import { KeycloakSessionService } from '../../services/keycloak-session.service';
import { SsoAuthService } from '../../services/sso-auth.service';
import { SumaSessionService } from '../../services/suma-session.service';

type CanalOpe = 'OPE2' | 'OPE3' | 'OPE8' | '';

@Component({
    selector: 'app-login-page',
    templateUrl: './login.page.html',
    styleUrls: ['./login.page.scss'],
    standalone: false
})
export class LoginPage implements OnInit {
  readonly useMock = environment.useMockAuth !== false;
  loading = false;
  error = '';
  info = '';
  sessionNotice = '';
  captchaToken = '';
  captchaSrc = '';
  showPass = false;
  /**
   * Canal SSO (como indexOce):
   * OPE2 Habituales · OPE3 Otros · OPE8 ORF → captcha siempre.
   * vacío = Portal Gestión (ip) / interno.
   */
  canal: CanalOpe = '';
  showCaptcha = false;
  /** Formulario clásico (b-sso) desplegado cuando Keycloak es el ingreso principal. */
  showClassic = false;
  kcRedirecting = false;
  /** Ingreso por el formulario con Keycloak: usuario y contraseña, luego el código del correo. */
  step: 'credenciales' | 'codigo' = 'credenciales';
  codeChallenge: EmailCodeChallenge | null = null;
  resending = false;
  /** Keycloak ya verificó usuario, contraseña y código; falta (o falló) la sesión SUMA de b-sso. */
  private identity: KeycloakDirectIdentity | null = null;

  form = this.fb.group({
    nombreUsuario: ['', Validators.required],
    password: ['', Validators.required],
    captcha: [''],
    codigo: [''],
  });

  constructor(
    private fb: FormBuilder,
    private sso: SsoAuthService,
    private session: SumaSessionService,
    private keycloak: KeycloakSessionService,
    private keycloakDirect: KeycloakDirectLoginService,
    private router: Router,
    private route: ActivatedRoute
  ) {}

  /** Los canales OPE2/3/8 (captcha y registro de operadores) siguen solo con el login clásico. */
  get keycloakOffered(): boolean {
    return this.keycloak.enabled && !this.showRegistrar;
  }

  get keycloakAvailable(): boolean {
    return this.keycloak.available;
  }

  get keycloakExchange(): boolean {
    return this.keycloak.sumaExchange;
  }

  get classicVisible(): boolean {
    return !this.keycloakOffered || !this.keycloakAvailable || this.showClassic;
  }

  /** El formulario autentica con Keycloak (código por correo) y luego abre la sesión SUMA. */
  get directMode(): boolean {
    return this.keycloakDirect.enabled && !this.showRegistrar && !this.useMock;
  }

  loginKeycloak(): void {
    this.error = '';
    this.kcRedirecting = true;
    this.keycloak.login().catch(() => {
      this.kcRedirecting = false;
      this.error = 'No se pudo iniciar el ingreso con Keycloak. Use el ingreso clásico.';
    });
  }

  get subtitle(): string {
    if (this.canal === 'OPE2') return 'Habituales · usuario, clave y verificación';
    if (this.canal === 'OPE3') return 'Otros operadores · usuario, clave y verificación';
    if (this.canal === 'OPE8') return 'Organizador ferial · usuario, clave y verificación';
    return 'Portal SUMA · operadores y técnicos';
  }

  /** Solo visible si entró por hub 1·3·4 (como indexLogin con OPE*, no Portal Gestión ip). */
  get showRegistrar(): boolean {
    return this.canal === 'OPE2' || this.canal === 'OPE3' || this.canal === 'OPE8';
  }

  get registroLink(): string {
    if (this.canal === 'OPE3') return '/login/registro/otros';
    if (this.canal === 'OPE8') return '/login/registro/orf';
    return '/login/registro/habituales';
  }

  get submitLabel(): string {
    if (this.loading) return 'Ingresando…';
    if (!this.directMode) return 'Iniciar sesión';
    return this.step === 'codigo' ? 'Verificar e ingresar' : 'Continuar';
  }

  ngOnInit(): void {
    const canalRaw = (this.route.snapshot.queryParamMap.get('canal') || '').toUpperCase();
    if (canalRaw === 'OPE2' || canalRaw === 'OPE3' || canalRaw === 'OPE8') {
      this.canal = canalRaw;
      this.setCaptchaVisible(true);
    }

    const msg = this.route.snapshot.queryParamMap.get('msg');
    const razon = this.route.snapshot.queryParamMap.get('razon');
    if (msg) this.sessionNotice = msg;
    else if (razon === 'expired') this.sessionNotice = this.session.messageFor('expired');
    else if (razon === 'remote') this.sessionNotice = this.session.messageFor('remote');
    else if (razon === 'invalid' || razon === 'http')
      this.sessionNotice = this.session.messageFor('invalid');

    if ((this.session.isLoggedIn() || this.keycloak.isLoggedIn()) && !razon) {
      void this.router.navigateByUrl('/portal');
    }
  }

  /**
   * Criterio SSO:
   * - OPE2/3/8: captcha siempre (como indexLogin).
   * - Portal Gestión (ip) / INTERNO: según captcha-required.
   */
  onUserBlur(): void {
    if (this.useMock) return;
    if (this.canal === 'OPE2' || this.canal === 'OPE3' || this.canal === 'OPE8') {
      this.setCaptchaVisible(true);
      return;
    }
    const user = (this.form.controls.nombreUsuario.value || '').trim();
    if (!user) {
      this.setCaptchaVisible(false);
      return;
    }
    forkJoin({
      externo: this.sso
        .captchaRequired(user, 'EXTERNO', 'ip')
        .pipe(catchError(() => of(null as boolean | null))),
      interno: this.sso
        .captchaRequired(user, 'INTERNO', '')
        .pipe(catchError(() => of(null as boolean | null))),
    }).subscribe(({ externo, interno }) => {
      if (externo === false) {
        this.setCaptchaVisible(false);
        return;
      }
      if (interno === false) {
        this.setCaptchaVisible(false);
        return;
      }
      this.setCaptchaVisible(true);
    });
  }

  refreshCaptcha(): void {
    this.captchaToken = String(Math.floor(Math.random() * 123456789));
    this.captchaSrc = this.sso.captchaImageUrl(this.captchaToken);
    this.form.controls.captcha.setValue('');
  }

  submit(): void {
    this.error = '';
    this.info = '';
    if (this.showCaptcha && !this.useMock) {
      this.form.controls.captcha.setValidators([Validators.required]);
      this.form.controls.captcha.updateValueAndValidity();
    }
    this.form.controls.codigo.setValidators(this.step === 'codigo' ? [Validators.required] : []);
    this.form.controls.codigo.updateValueAndValidity();
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading = true;
    const v = this.form.getRawValue();
    const captcha = this.showCaptcha ? v.captcha || undefined : undefined;
    const captchaToken = this.showCaptcha && !this.useMock ? this.captchaToken : undefined;

    if (this.directMode) {
      this.submitDirect(captcha, captchaToken);
      return;
    }

    // Canal Habituales/Otros/ORF: autenticar con ese operador (como SSO).
    if (this.canal === 'OPE2' || this.canal === 'OPE3' || this.canal === 'OPE8') {
      this.sso
        .login({
          nombreUsuario: v.nombreUsuario || '',
          password: v.password || '',
          tipo: 'EXTERNO',
          captcha,
          captchaToken,
          operador: this.canal,
        })
        .subscribe({
          next: (res) => this.onLoginOk(res),
          error: (err) => this.onLoginErr(err),
        });
      return;
    }

    this.sso.loginAuto(v.nombreUsuario || '', v.password || '', captcha, captchaToken).subscribe({
      next: (res) => this.onLoginOk(res),
      error: (err) => this.onLoginErr(err),
    });
  }

  /** Pide otro código al correo (Keycloak aplica la espera y el límite de envíos). */
  resendCode(): void {
    const v = this.form.getRawValue();
    this.error = '';
    this.info = '';
    this.resending = true;
    this.keycloakDirect.resendCode(v.nombreUsuario || '', v.password || '').subscribe({
      next: (challenge) => {
        this.resending = false;
        this.codeChallenge = challenge;
        this.form.controls.codigo.setValue('');
        this.info = 'Enviamos un código nuevo a su correo.';
      },
      error: (err) => {
        this.resending = false;
        this.error = String(err?.message || 'No se pudo reenviar el código');
      },
    });
  }

  /** Vuelve al paso de usuario y contraseña, descartando el ingreso en curso. */
  restartDirect(): void {
    this.keycloakDirect.logout().subscribe();
    this.identity = null;
    this.codeChallenge = null;
    this.step = 'credenciales';
    this.error = '';
    this.info = '';
    this.form.controls.password.setValue('');
    this.form.controls.codigo.setValue('');
  }

  private submitDirect(captcha?: string, captchaToken?: string): void {
    const v = this.form.getRawValue();
    const user = v.nombreUsuario || '';
    const password = v.password || '';

    if (this.identity) {
      this.openSumaSession(password, captcha, captchaToken);
      return;
    }
    if (this.step === 'credenciales') {
      this.keycloakDirect.submitCredentials(user, password).subscribe({
        next: (result) => {
          if (result.kind === 'ok') {
            this.identity = result.identity;
            this.openSumaSession(password, captcha, captchaToken);
            return;
          }
          this.loading = false;
          this.codeChallenge = result.challenge;
          this.step = 'codigo';
        },
        error: (err) => this.onDirectErr(err),
      });
      return;
    }
    this.keycloakDirect.verifyCode(user, password, v.codigo || '').subscribe({
      next: (identity) => {
        this.identity = identity;
        this.openSumaSession(password, captcha, captchaToken);
      },
      error: (err) => {
        this.form.controls.codigo.setValue('');
        this.onDirectErr(err);
      },
    });
  }

  /** Keycloak verificó al usuario: abre la sesión SUMA de b-sso con el mismo login que el clásico. */
  private openSumaSession(password: string, captcha?: string, captchaToken?: string): void {
    const id = this.identity as KeycloakDirectIdentity;
    this.sso
      .loginAs(this.sso.normalizeUsername(id.nombreUsuario, id.tipo), id.tipo, password, captcha, captchaToken)
      .subscribe({
        next: (res) => {
          this.identity = null;
          this.form.reset();
          this.onLoginOk(res);
        },
        error: (err) => {
          this.loading = false;
          const msg = String(err?.error?.result || err?.message || '');
          if (/verificaci[oó]n|captcha/i.test(msg)) {
            this.error = 'Escriba el texto de la imagen para abrir la sesión SUMA.';
            this.setCaptchaVisible(true);
            if (captchaToken) this.refreshCaptcha();
            return;
          }
          this.error = `Se verificó su identidad, pero no se pudo abrir la sesión SUMA: ${msg || 'error desconocido'}`;
          if (this.showCaptcha) this.refreshCaptcha();
        },
      });
  }

  private onDirectErr(err: any): void {
    this.loading = false;
    this.error = String(err?.message || 'No se pudo autenticar');
  }

  private onLoginOk(res: { token: string; url: string; jwt?: string; tipo: 'EXTERNO' | 'INTERNO'; usuario: string }): void {
    this.loading = false;
    this.session.establish(res);
    void this.router.navigateByUrl('/portal');
  }

  private onLoginErr(err: any): void {
    this.loading = false;
    const body = err?.error;
    this.error =
      (typeof body?.result === 'string' && body.result) ||
      err?.message ||
      'No se pudo autenticar';
    if (!this.useMock && /verificaci[oó]n|captcha/i.test(this.error)) {
      this.setCaptchaVisible(true);
    } else if (this.showCaptcha && !this.useMock) {
      this.refreshCaptcha();
    }
  }

  private setCaptchaVisible(visible: boolean): void {
    const was = this.showCaptcha;
    this.showCaptcha = visible;
    if (visible) {
      this.form.controls.captcha.setValidators([Validators.required]);
      if (!was || !this.captchaSrc) this.refreshCaptcha();
    } else {
      this.form.controls.captcha.clearValidators();
      this.form.controls.captcha.setValue('');
      this.captchaToken = '';
      this.captchaSrc = '';
    }
    this.form.controls.captcha.updateValueAndValidity();
  }
}
