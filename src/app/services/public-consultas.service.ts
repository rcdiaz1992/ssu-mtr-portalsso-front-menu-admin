import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';

export interface ParamItem {
  codigo: string;
  descripcion: string;
}

/** Consultas públicas indexOce → APIs OCE / ingreso / mensajería. */
@Injectable({ providedIn: 'root' })
export class PublicConsultasService {
  constructor(private http: HttpClient) {}

  private apiBase(path: string): string {
    const p = path.startsWith('/') ? path : `/${path}`;
    const host = String(environment.hostIp || '').replace(/\/$/, '');
    return host ? `${host}${p}` : p;
  }

  /** PDF reportes OCE (mismo reporteService del SSO). */
  openPdfReport(path: string, params: unknown): Observable<void> {
    const url = this.apiBase(path);
    // SSO manda angular.toJson(obj) como body string.
    const body =
      typeof params === 'string' ? params : JSON.stringify(params ?? {});
    return this.http
      .post(url, body, {
        headers: new HttpHeaders({ 'Content-Type': 'application/json' }),
        responseType: 'arraybuffer',
      })
      .pipe(
        map((buf) => {
          const file = new Blob([buf], { type: 'application/pdf' });
          const fileURL = URL.createObjectURL(file);
          window.open(fileURL, '_blank', 'noopener');
        })
      );
  }

  loadTiposOperador(): Observable<ParamItem[]> {
    return this.http.get<any>(this.apiBase('/b-param/rest/tipoOperador')).pipe(
      map((res) => {
        const list: any[] = Array.isArray(res?.result)
          ? res.result
          : Array.isArray(res)
            ? res
            : [];
        const drop = new Set(['FRO', 'UZF', 'DESADU', 'IMP', 'EXP']);
        return list
          .filter((o) => o?.codigo && !drop.has(String(o.codigo)))
          .map((o) => ({
            codigo: String(o.codigo),
            descripcion: String(o.descripcion || o.codigo),
          }));
      }),
      catchError(() => of([]))
    );
  }

  loadPaisesLimitrofes(): Observable<ParamItem[]> {
    return this.http
      .get<any>(this.apiBase('/b-param/rest/pais'), {
        params: { lista: 'pais.limitrofe' },
      })
      .pipe(
        map((res) => this.mapParamList(res)),
        catchError(() => of([]))
      );
  }

  loadDepartamentos(): Observable<ParamItem[]> {
    return this.http.get<any>(this.apiBase('/b-param/rest/departamento')).pipe(
      map((res) => this.mapParamList(res)),
      catchError(() => of([]))
    );
  }

  loadMunicipios(depCodigo: string): Observable<ParamItem[]> {
    if (!depCodigo) return of([]);
    return this.http
      .get<any>(
        this.apiBase(
          `/b-param/rest/departamento/${encodeURIComponent(depCodigo)}/municipio`
        )
      )
      .pipe(
        map((res) => this.mapParamList(res)),
        catchError(() => of([]))
      );
  }

  consultaEstadoOperador(doc: string, tipo: string): Observable<any> {
    return this.http.get<any>(
      this.apiBase(
        `/b-oce/rest/gestor-transaccional/operadores/consulta-estado/tipo-suspension/${encodeURIComponent(doc)}/${encodeURIComponent(tipo)}`
      )
    );
  }

  consultaTramiteRegistro(doc: string, tipo: string): Observable<any> {
    return this.http.get<any>(
      this.apiBase(
        `/b-gestor-mensajeria/rest/tarea/estado/nit/${encodeURIComponent(doc)}/${encodeURIComponent(tipo)}`
      )
    );
  }

  consultaDam(body: Record<string, string>): Observable<any> {
    return this.http.post<any>(
      this.apiBase('/b-ingreso/api/json/dam/consulta/publica'),
      body
    );
  }

  consultaDim(body: Record<string, string>): Observable<any> {
    return this.http.post<any>(
      this.apiBase('/b-ingreso/api/json/dim/consulta/publica'),
      body
    );
  }

  consultaMic(numMic: string): Observable<any> {
    const estados = 'AUTORIZADO,CONCLUIDO,REGISTRADO,ANULADO,OBSERVADO';
    return this.http.get<any>(
      this.apiBase(
        `/b-ingreso/api/json/manifiesto/consulta/publica/${encodeURIComponent(numMic)}?estados=${estados}`
      )
    );
  }

  /**
   * Valija diplomática — mismo check que indexOce:
   * GET /b-ingreso/api/json/consultagt/diplomatico/{doc}/{tipo}
   * success=true → habilitado.
   */
  /**
   * OCA (indexOce): con Auth-Token de login/OCA valida que el operador sea ocasional.
   * GET /b-oce/rest/operador/empresa/firmaDigital?nit=&tipoDocumentoIdentificacion=
   */
  checkOperadorOca(
    token: string,
    doc: string,
    tipoDoc: string
  ): Observable<{ ok: boolean; message: string }> {
    const nro = String(doc || '').trim();
    const tip = String(tipoDoc || '').trim();
    const url = this.apiBase(
      `/b-oce/rest/operador/empresa/firmaDigital?nit=${encodeURIComponent(nro)}&tipoDocumentoIdentificacion=${encodeURIComponent(tip)}`
    );
    return this.http
      .get<any>(url, {
        headers: new HttpHeaders({ 'Auth-Token': String(token || '') }),
      })
      .pipe(
        map((data) => {
          if (!data?.success) {
            const msg =
              typeof data?.result === 'string'
                ? data.result
                : 'No se pudo validar el operador ocasional.';
            return { ok: false, message: msg };
          }
          const tipos: any[] = Array.isArray(data?.result?.tiposOperador)
            ? data.result.tiposOperador
            : [];
          const isOca = tipos.some(
            (t) => String(t?.codigo || '').toUpperCase() === 'OCA'
          );
          if (!isOca) {
            return { ok: false, message: 'El operador no es ocasional.' };
          }
          return { ok: true, message: '' };
        }),
        catchError(() =>
          of({ ok: false, message: 'No se pudo validar el operador ocasional.' })
        )
      );
  }

  checkDiplomatico(doc: string, tipoDoc: string): Observable<{ ok: boolean; message: string }> {
    const nro = String(doc || '').trim();
    const tip = String(tipoDoc || '').trim();
    return this.http
      .get<any>(
        this.apiBase(
          `/b-ingreso/api/json/consultagt/diplomatico/${encodeURIComponent(nro)}/${encodeURIComponent(tip)}`
        )
      )
      .pipe(
        map((data) => {
          if (data?.success) return { ok: true, message: '' };
          const msg =
            typeof data?.result === 'string'
              ? data.result
              : 'No habilitado para valija diplomática.';
          return { ok: false, message: msg };
        }),
        catchError(() =>
          of({ ok: false, message: 'No se pudo validar la valija diplomática.' })
        )
      );
  }

  private mapParamList(res: any): ParamItem[] {
    const list: any[] = Array.isArray(res?.result)
      ? res.result
      : Array.isArray(res)
        ? res
        : [];
    return list
      .filter((o) => o?.codigo || o?.descripcion)
      .map((o) => ({
        codigo: String(o.codigo ?? o.id ?? ''),
        descripcion: String(o.descripcion || o.nombre || o.codigo || ''),
      }));
  }
}
