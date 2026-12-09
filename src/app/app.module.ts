import { APP_INITIALIZER, NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { KeycloakAngularModule } from 'keycloak-angular';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { PortalHomePage } from './pages/portal-home/portal-home.page';
import { PublicHubPage } from './pages/public-hub/public-hub.page';
import { NhHubPage } from './pages/nh-hub/nh-hub.page';
import { NhOpsPage } from './pages/nh-ops/nh-ops.page';
import { NhRegistroPage } from './pages/nh-registro/nh-registro.page';
import { MenuAdminPage } from './pages/menu-admin/menu-admin.page';
import { ConfirmDialogComponent } from './components/confirm-dialog/confirm-dialog.component';
import { environment } from 'src/environments/environment';
import { SumaAuthInterceptor } from './interceptors/suma-auth.interceptor';
import { MatIconModule } from '@angular/material/icon';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { KeycloakSessionService } from './services/keycloak-session.service';

function initKeycloak(keycloak: KeycloakSessionService): () => Promise<boolean> {
  return () => keycloak.init();
}


@NgModule({ declarations: [
        AppComponent,
        PortalHomePage,
        PublicHubPage,
        NhHubPage,
        NhOpsPage,
        NhRegistroPage,
        MenuAdminPage,
        ConfirmDialogComponent,
    ],
    bootstrap: [AppComponent], 
    imports: [
        BrowserModule,
        BrowserAnimationsModule,
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        AppRoutingModule,
        MatFormFieldModule,
        MatInputModule,
        MatSelectModule,
        MatButtonModule,
        MatIconModule,
        DragDropModule,
        KeycloakAngularModule
      ],       providers: [
        { provide: 'ENV', useValue: environment },
        {
          provide: APP_INITIALIZER,
          useFactory: initKeycloak,
          deps: [KeycloakSessionService],
          multi: true,
        },
        { provide: HTTP_INTERCEPTORS, useClass: SumaAuthInterceptor, multi: true },
        provideHttpClient(withInterceptorsFromDi()),
    ] })
export class AppModule {}
