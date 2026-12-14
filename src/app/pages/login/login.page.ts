import { Component, ElementRef, OnDestroy, OnInit, QueryList, ViewChildren } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { environment } from 'src/environments/environment';
import {
  EmailCodeChallenge,
  KeycloakDirectIdentity,
  KeycloakDirectLoginService,
  OtpChannel,
  TotpSetupChallenge,
} from '../../services/keycloak-direct-login.service';
import { KeycloakSessionService } from '../../services/keycloak-session.service';
import { SsoAuthService } from '../../services/sso-auth.service';
import { SumaSessionService } from '../../services/suma-session.service';
import { TrustedDeviceService } from '../../services/trusted-device.service';

type CanalOpe = 'OPE2' | 'OPE3' | 'OPE8' | '';

@Component({
    selector: 'app-login-page',
    templateUrl: './login.page.html',
    styleUrls: ['./login.page.scss'],
    standalone: false
})
export class LoginPage implements OnInit, OnDestroy {
  readonly useMock = environment.useMockAuth !== false;
  private static readonly TOTP_ALREADY_CLOSE_SECONDS = 10;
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
  /** Ingreso por el formulario con Keycloak: usuario y contraseña, luego OTP correo o TOTP. */
  step: 'credenciales' | 'codigo' = 'credenciales';
  /** Canal de 2FA elegido en el formulario (correo por defecto). */
  otpChannel: OtpChannel = 'email';
  codeChallenge: EmailCodeChallenge | null = null;
  /** Modal de enrolamiento TOTP (QR) en la misma vista de login. */
  showTotpSetup = false;
  totpSetupLoading = false;
  totpSetupError = '';
  totpSetupChallenge: TotpSetupChallenge | null = null;
  totpSetupCode = '';
  /** Usuario ya tiene TOTP: mensaje informativo + cierre automático. */
  totpAlreadyConfigured = false;
  totpAlreadyCloseIn = 0;
  /** Casillas del OTP (un dígito por índice); se sincroniza con form.codigo. */
  codeDigits: string[] = [];
  resending = false;
  /** Keycloak ya verificó usuario, contraseña y código; falta (o falló) la sesión SUMA de b-sso. */
  private identity: KeycloakDirectIdentity | null = null;
  /** Marcar este navegador como dispositivo de confianza tras el OTP (máx. 5 en SSO). */
  trustThisDevice = true;
  private totpAlreadyTimer: ReturnType<typeof setInterval> | null = null;

  @ViewChildren('otpDigit') private otpDigitInputs?: QueryList<ElementRef<HTMLInputElement>>;

  form = this.fb.group({
    nombreUsuario: ['', Validators.required],
    email: [''],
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
    private trustedDevice: TrustedDeviceService,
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

  /** El formulario autentica con Keycloak (código por correo o app) y luego abre la sesión SUMA. */
  get directMode(): boolean {
    return this.keycloakDirect.enabled && !this.showRegistrar && !this.useMock;
  }

  get otpChannelIsEmail(): boolean {
    return this.otpChannel === 'email';
  }

  get totpQrSrc(): string {
    const b64 = this.totpSetupChallenge?.qrCode || '';
    return b64 ? `data:image/png;base64,${b64}` : '';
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
    this.syncEmailValidators();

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

  ngOnDestroy(): void {
    this.clearTotpAlreadyTimer();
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
    if (this.step === 'codigo') {
      const len = this.codeDigits.length || this.codeChallenge?.codeLength || 6;
      this.form.controls.codigo.setValidators([
        Validators.required,
        Validators.minLength(len),
        Validators.maxLength(len),
        Validators.pattern(/^\d+$/),
      ]);
    } else {
      this.form.controls.codigo.setValidators([]);
    }
    this.form.controls.codigo.updateValueAndValidity();
    this.syncEmailValidators();
    const email = (this.form.controls.email.value || '').trim();
    if (email !== (this.form.controls.email.value || '')) {
      this.form.controls.email.setValue(email);
    }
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

  /** Cambia el canal de 2FA en el paso de credenciales. */
  setOtpChannel(channel: OtpChannel): void {
    if (this.step !== 'credenciales' || this.loading) return;
    this.otpChannel = channel;
    this.error = '';
    this.info = '';
    this.syncEmailValidators();
  }

  /** Abre el modal de QR usando usuario/contraseña ya escritos en el formulario. */
  openTotpSetup(): void {
    this.error = '';
    this.info = '';
    this.totpSetupError = '';
    this.clearTotpAlreadyTimer();
    this.totpAlreadyConfigured = false;
    this.totpAlreadyCloseIn = 0;
    const v = this.form.getRawValue();
    const user = (v.nombreUsuario || '').trim();
    const password = v.password || '';
    if (!user || !password) {
      this.error = 'Ingrese usuario y contraseña antes de configurar el autenticador.';
      this.form.controls.nombreUsuario.markAsTouched();
      this.form.controls.password.markAsTouched();
      return;
    }
    this.showTotpSetup = true;
    this.totpSetupChallenge = null;
    this.totpSetupCode = '';
    this.totpSetupLoading = true;
    this.keycloakDirect.beginTotpSetup(user, password).subscribe({
      next: (challenge) => {
        this.totpSetupLoading = false;
        this.totpSetupChallenge = challenge;
      },
      error: (err) => {
        this.totpSetupLoading = false;
        const msg = String(err?.message || 'No se pudo iniciar la configuración');
        if (/ya tiene un autenticador/i.test(msg)) {
          this.totpAlreadyConfigured = true;
          this.totpSetupError = '';
          this.startTotpAlreadyCloseTimer();
          return;
        }
        this.totpSetupError = msg;
      },
    });
  }

  closeTotpSetup(): void {
    this.clearTotpAlreadyTimer();
    this.showTotpSetup = false;
    this.totpSetupLoading = false;
    this.totpSetupError = '';
    this.totpSetupChallenge = null;
    this.totpSetupCode = '';
    this.totpAlreadyConfigured = false;
    this.totpAlreadyCloseIn = 0;
  }

  private startTotpAlreadyCloseTimer(): void {
    this.clearTotpAlreadyTimer();
    this.totpAlreadyCloseIn = LoginPage.TOTP_ALREADY_CLOSE_SECONDS;
    this.totpAlreadyTimer = setInterval(() => {
      this.totpAlreadyCloseIn -= 1;
      if (this.totpAlreadyCloseIn <= 0) {
        this.closeTotpSetup();
      }
    }, 1000);
  }

  private clearTotpAlreadyTimer(): void {
    if (this.totpAlreadyTimer != null) {
      clearInterval(this.totpAlreadyTimer);
      this.totpAlreadyTimer = null;
    }
  }

  confirmTotpSetup(): void {
    if (!this.totpSetupChallenge) return;
    const code = (this.totpSetupCode || '').replace(/\D/g, '');
    if (code.length < (this.totpSetupChallenge.digits || 6)) {
      this.totpSetupError = 'Ingrese el código de 6 dígitos que muestra la aplicación.';
      return;
    }
    const v = this.form.getRawValue();
    this.totpSetupError = '';
    this.totpSetupLoading = true;
    this.keycloakDirect
      .confirmTotpSetup(v.nombreUsuario || '', v.password || '', this.totpSetupChallenge.secret, code)
      .subscribe({
        next: () => {
          this.totpSetupLoading = false;
          this.closeTotpSetup();
          this.otpChannel = 'totp';
          this.syncEmailValidators();
          this.info = 'Autenticador configurado. Continúe e ingrese el código de la aplicación.';
        },
        error: (err) => {
          this.totpSetupLoading = false;
          this.totpSetupError = String(err?.message || 'No se pudo confirmar el código');
        },
      });
  }

  /** Pide otro código al correo (Keycloak aplica la espera y el límite de envíos). */
  resendCode(): void {
    if (this.otpChannel !== 'email') return;
    const v = this.form.getRawValue();
    this.error = '';
    this.info = '';
    this.resending = true;
    this.keycloakDirect
      .resendCode(v.nombreUsuario || '', v.password || '', (v.email || '').trim(), {
        trustedDevice: this.trustedDevice.getOrCreateDeviceId(),
      })
      .subscribe({
        next: (challenge) => {
          this.resending = false;
          this.codeChallenge = challenge;
          this.otpChannel = challenge.channel;
          this.resetCodeDigits(challenge.codeLength);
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
    this.codeDigits = [];
    this.step = 'credenciales';
    this.error = '';
    this.info = '';
    this.form.controls.password.setValue('');
    this.form.controls.codigo.setValue('');
    this.syncEmailValidators();
  }

  onCodeDigitInput(index: number, event: Event): void {
    const input = event.target as HTMLInputElement;
    const raw = (input.value || '').replace(/\D/g, '');
    if (raw.length > 1) {
      this.applyCodeDigits(raw, index);
      return;
    }
    this.codeDigits[index] = raw.slice(0, 1);
    input.value = this.codeDigits[index];
    this.syncCodigoFromDigits();
    if (this.codeDigits[index] && index < this.codeDigits.length - 1) {
      this.focusDigit(index + 1);
    }
  }

  onCodeKeydown(index: number, event: KeyboardEvent): void {
    if (event.key === 'Backspace') {
      if (this.codeDigits[index]) {
        this.codeDigits[index] = '';
        this.syncCodigoFromDigits();
        return;
      }
      if (index > 0) {
        event.preventDefault();
        this.codeDigits[index - 1] = '';
        this.syncCodigoFromDigits();
        this.focusDigit(index - 1);
      }
      return;
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.focusDigit(index - 1);
    } else if (event.key === 'ArrowRight' && index < this.codeDigits.length - 1) {
      event.preventDefault();
      this.focusDigit(index + 1);
    }
  }

  onCodePaste(event: ClipboardEvent): void {
    event.preventDefault();
    const text = (event.clipboardData?.getData('text') || '').replace(/\D/g, '');
    if (!text) return;
    this.applyCodeDigits(text, 0);
  }

  onCodeDigitFocus(index: number): void {
    const el = this.otpDigitInputs?.get(index)?.nativeElement;
    el?.select();
  }

  private submitDirect(captcha?: string, captchaToken?: string): void {
    const v = this.form.getRawValue();
    const user = v.nombreUsuario || '';
    const password = v.password || '';
    const email = (v.email || '').trim();
    const deviceOpts = {
      trustedDevice: this.trustedDevice.getOrCreateDeviceId(),
      trustDevice: this.trustThisDevice,
    };

    if (this.identity) {
      this.openSumaSession(password, captcha, captchaToken);
      return;
    }
    if (this.step === 'credenciales') {
      this.keycloakDirect
        .submitCredentials(user, password, email, { ...deviceOpts, channel: this.otpChannel })
        .subscribe({
          next: (result) => {
            if (result.kind === 'ok') {
              this.identity = result.identity;
              this.openSumaSession(password, captcha, captchaToken);
              return;
            }
            this.loading = false;
            this.codeChallenge = result.challenge;
            this.otpChannel = result.challenge.channel;
            this.step = 'codigo';
            this.resetCodeDigits(result.challenge.codeLength);
          },
          error: (err) => {
            if (this.otpChannel === 'totp' && /configur[oó]|autenticador|Google Authenticator/i.test(String(err?.message || ''))) {
              this.loading = false;
              this.openTotpSetup();
              return;
            }
            this.onDirectErr(err);
          },
        });
      return;
    }
    this.keycloakDirect
      .verifyCode(user, password, v.codigo || '', email, { ...deviceOpts, channel: this.otpChannel })
      .subscribe({
        next: (identity) => {
          this.identity = identity;
          this.openSumaSession(password, captcha, captchaToken);
        },
        error: (err) => {
          this.resetCodeDigits(this.codeChallenge?.codeLength || this.codeDigits.length || 6);
          this.onDirectErr(err);
        },
      });
  }

  private resetCodeDigits(length: number): void {
    const len = Math.max(4, Math.min(12, Number(length) || 6));
    this.codeDigits = Array.from({ length: len }, () => '');
    this.form.controls.codigo.setValue('');
    setTimeout(() => this.focusDigit(0), 0);
  }

  private applyCodeDigits(digits: string, start: number): void {
    const chars = digits.slice(0, this.codeDigits.length - start).split('');
    for (let i = 0; i < this.codeDigits.length; i++) {
      if (i < start) continue;
      this.codeDigits[i] = chars[i - start] || '';
    }
    this.syncCodigoFromDigits();
    const filled = start + chars.length;
    this.focusDigit(Math.min(filled, this.codeDigits.length - 1));
  }

  private syncCodigoFromDigits(): void {
    this.form.controls.codigo.setValue(this.codeDigits.join(''), { emitEvent: false });
  }

  private focusDigit(index: number): void {
    const el = this.otpDigitInputs?.get(index)?.nativeElement;
    if (!el) return;
    el.focus();
    el.select();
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

  /** El correo solo lo exige el canal OTP por correo; TOTP y clásico no. */
  private syncEmailValidators(): void {
    const email = this.form.controls.email;
    if (this.directMode && this.otpChannel === 'email') {
      email.setValidators([
        Validators.required,
        Validators.pattern(/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/),
      ]);
    } else {
      email.setValidators([]);
    }
    email.updateValueAndValidity({ emitEvent: false });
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
