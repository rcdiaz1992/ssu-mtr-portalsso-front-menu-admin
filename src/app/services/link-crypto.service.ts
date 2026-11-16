import { Injectable } from '@angular/core';
import { environment } from 'src/environments/environment';

/**
 * Cifrado/descifrado genérico de textos y rutas (URL-safe).
 * Uso típico: ofuscar segmentos de navegación del hub u otros deep-links.
 *
 * Nota: es ofuscación cliente (clave en el front); no sustituye auth/autorización.
 */
@Injectable({ providedIn: 'root' })
export class LinkCryptoService {
  private readonly key = String(
    (environment as { linkCryptoKey?: string }).linkCryptoKey || 'suma-portal-link-v1'
  );

  /** Prefijo de rutas cifradas del hub: /hub/p/:token */
  static readonly HUB_TOKEN_PREFIX = 'p';

  /** Cifra un texto arbitrario → token URL-safe. */
  encrypt(plain: string): string {
    const raw = this.utf8ToBytes(String(plain ?? ''));
    const mixed = this.xorBytes(raw, this.keyBytes());
    // versión + payload
    const packed = new Uint8Array(1 + mixed.length);
    packed[0] = 1;
    packed.set(mixed, 1);
    return this.bytesToBase64Url(packed);
  }

  /** Descifra un token; null si es inválido. */
  decrypt(token: string): string | null {
    try {
      const packed = this.base64UrlToBytes(String(token ?? '').trim());
      if (!packed.length || packed[0] !== 1) return null;
      const plain = this.xorBytes(packed.subarray(1), this.keyBytes());
      return this.bytesToUtf8(plain);
    } catch {
      return null;
    }
  }

  /** Cifra segmentos de ruta: ['consultas','con-oce'] → token */
  encryptSegments(segments: string[]): string {
    const clean = (segments || []).map((s) => String(s).trim()).filter(Boolean);
    return this.encrypt(clean.join('/'));
  }

  /** Descifra token → segmentos; null si falla. */
  decryptSegments(token: string): string[] | null {
    const plain = this.decrypt(token);
    if (plain == null) return null;
    if (!plain.trim()) return [];
    return plain.split('/').map((s) => s.trim()).filter(Boolean);
  }

  /** Construye enlace de hub cifrado: /hub o /hub/p/<token> */
  buildHubLink(segments: string[]): string {
    const clean = (segments || []).map((s) => String(s).trim()).filter(Boolean);
    if (!clean.length) return '/hub';
    return `/hub/${LinkCryptoService.HUB_TOKEN_PREFIX}/${this.encryptSegments(clean)}`;
  }

  /** Comandos de Router.navigate para el hub cifrado. */
  hubNavigateCommands(segments: string[]): any[] {
    const clean = (segments || []).map((s) => String(s).trim()).filter(Boolean);
    if (!clean.length) return ['/hub'];
    return ['/hub', LinkCryptoService.HUB_TOKEN_PREFIX, this.encryptSegments(clean)];
  }

  private keyBytes(): Uint8Array {
    return this.utf8ToBytes(this.key);
  }

  private xorBytes(data: Uint8Array, key: Uint8Array): Uint8Array {
    if (!key.length) return data.slice();
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) {
      out[i] = data[i] ^ key[i % key.length];
    }
    return out;
  }

  private utf8ToBytes(text: string): Uint8Array {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(text);
    }
    const escaped = unescape(encodeURIComponent(text));
    const out = new Uint8Array(escaped.length);
    for (let i = 0; i < escaped.length; i++) out[i] = escaped.charCodeAt(i);
    return out;
  }

  private bytesToUtf8(bytes: Uint8Array): string {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder().decode(bytes);
    }
    let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }

  private bytesToBase64Url(bytes: Uint8Array): string {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin);
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  private base64UrlToBytes(token: string): Uint8Array {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
}
