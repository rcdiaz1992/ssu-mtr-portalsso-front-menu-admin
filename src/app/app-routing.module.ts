import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { PortalHomePage } from './pages/portal-home/portal-home.page';
import { PublicHubPage } from './pages/public-hub/public-hub.page';
import { NhHubPage } from './pages/nh-hub/nh-hub.page';
import { NhOpsPage } from './pages/nh-ops/nh-ops.page';
import { NhRegistroPage } from './pages/nh-registro/nh-registro.page';
import { MenuAdminPage } from './pages/menu-admin/menu-admin.page';
import { SumaAuthGuard } from './guards/suma-auth.guard';

const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    loadChildren: () => import('./pages/login/login.module').then((m) => m.LoginModule),
  },
  /** indexOce público: 4 cubos (registro / ops NH / consultas / utilitarios). */
  //{ path: 'hub', component: PublicHubPage },
  {
    path: 'portal/menu-admin',
    component: MenuAdminPage,
    canActivate: [SumaAuthGuard],
  },
  {
    path: 'portal',
    component: PortalHomePage,
    canActivate: [SumaAuthGuard],
    data: { allowKeycloak: true },
  },
  /** Rutas NH específicas antes del hub con parámetros. */
  { path: 'hub/no-habituales', component: NhHubPage, canActivate: [SumaAuthGuard] },
  { path: 'hub/no-habituales/ops', component: NhOpsPage, canActivate: [SumaAuthGuard] },
  { path: 'hub/no-habituales/registro', component: NhRegistroPage, canActivate: [SumaAuthGuard] },
  /**
   * Hub público:
   * - /hub
   * - /hub/p/:token  → ruta cifrada (genérica)
   * - /hub/:l1...    → compat. rutas claras (se reescriben a /hub/p/...)
   */
  { path: 'hub', pathMatch: 'full', component: PublicHubPage },
  { path: 'hub/p/:token', component: PublicHubPage },
  { path: 'hub/:l1', component: PublicHubPage },
  { path: 'hub/:l1/:l2', component: PublicHubPage },
  { path: 'hub/:l1/:l2/:l3', component: PublicHubPage },
  { path: 'portal', component: PortalHomePage, canActivate: [SumaAuthGuard] },
  { path: 'no-habituales', redirectTo: 'hub/no-habituales' },
  { path: 'registro', redirectTo: 'hub/registro' },
  { path: '**', redirectTo: 'login' },
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule],
})
export class AppRoutingModule {}
