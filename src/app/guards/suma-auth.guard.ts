import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, UrlTree } from '@angular/router';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { KeycloakSessionService } from '../services/keycloak-session.service';
import { SumaSessionService } from '../services/suma-session.service';

/**
 * Exige token SUMA. Las rutas con `data: { allowKeycloak: true }` aceptan también una sesión
 * Keycloak sin token SUMA (solo identidad: sin menú ni módulos legacy).
 */
@Injectable({ providedIn: 'root' })
export class SumaAuthGuard implements CanActivate {
  constructor(
    private session: SumaSessionService,
    private keycloak: KeycloakSessionService,
    private router: Router
  ) {}

  canActivate(route: ActivatedRouteSnapshot): Observable<boolean | UrlTree> | boolean | UrlTree {
    if (!this.session.isLoggedIn()) {
      if (route.data?.['allowKeycloak'] === true && this.keycloak.isLoggedIn()) {
        return true;
      }
      return this.router.createUrlTree(['/login'], {
        queryParams: { razon: 'missing', msg: 'Debe iniciar sesión.' },
      });
    }
    return this.session.validateOnce().pipe(
      map((ok) =>
        ok
          ? true
          : this.router.createUrlTree(['/login'], {
              queryParams: {
                razon: 'invalid',
                msg: 'La sesión ya no es válida.',
              },
            })
      ),
      catchError(() => of(true))
    );
  }
}
