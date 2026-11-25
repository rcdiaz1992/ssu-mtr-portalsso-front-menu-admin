import { Injectable } from '@angular/core';

/**
 * Identificador estable del navegador para dispositivos de confianza (OTP).
 * Se envía a Keycloak como {@code trusted_device}; el SSO guarda SHA-256 y aplica tope 5 / FIFO.
 */
@Injectable({ providedIn: 'root' })
export class TrustedDeviceService {
  private static readonly STORAGE_KEY = 'suma.trusted_device.id';

  /** UUID persistente en localStorage; se crea la primera vez. */
  getOrCreateDeviceId(): string {
    try {
      const existing = localStorage.getItem(TrustedDeviceService.STORAGE_KEY);
      if (existing && existing.length >= 8 && existing.length <= 512) {
        return existing;
      }
      const created = crypto.randomUUID();
      localStorage.setItem(TrustedDeviceService.STORAGE_KEY, created);
      return created;
    } catch {
      return crypto.randomUUID();
    }
  }
}
