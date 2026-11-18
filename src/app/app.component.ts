import { Component } from '@angular/core';
import { DOCKER_TAG } from 'src/environments/version-tag';
import { ThemeService } from './services/theme.service';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    styleUrls: ['./app.component.scss'],
    standalone: false
})
export class AppComponent {
  title = 'SUMA Portal';
  /** Versión visible (pipeline CI escribe DOCKER_TAG). */
  _appVersion: string = DOCKER_TAG;
  version = DOCKER_TAG;

  constructor(private theme: ThemeService) {
    // Aplica tema claro/oscuro global al arrancar (login, portal, hub…).
    void this.theme.theme;
  }
}
