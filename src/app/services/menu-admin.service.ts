import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { environment } from 'src/environments/environment';

export interface MenuAdminOption {
  id: number;
  groupId: number;
  title: string;
  legacyMenuId?: number;
  path?: string;
  moduleId?: number;
  moduleCode?: string;
  sortOrder: number;
  enabled: boolean;
  roleIds?: number[];
}

export interface MenuAdminGroup {
  id: number;
  familyId: number;
  code: string;
  name: string;
  icon?: string;
  sortOrder: number;
  enabled: boolean;
  options: MenuAdminOption[];
}

export interface MenuAdminFamily {
  id: number;
  code: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  sortOrder: number;
  enabled: boolean;
  groups: MenuAdminGroup[];
}

export interface MenuAdminTree {
  families: MenuAdminFamily[];
}

export interface MenuAdminCatalogItem {
  id: number;
  title: string;
  legacyMenuId?: number;
  enabled?: boolean;
}

export interface MenuAdminModule {
  id: number;
  codigo: string;
  url?: string;
}

export interface MenuAdminRole {
  id: number;
  nombreRole: string;
  descripcion?: string;
}

export interface MenuAdminCatalog {
  items: MenuAdminCatalogItem[];
  modules: MenuAdminModule[];
  roles: MenuAdminRole[];
}

@Injectable({ providedIn: 'root' })
export class MenuAdminService {
  constructor(private http: HttpClient) {}

  private base(token: string): string {
    return `${environment.ssoApi}/menu/admin`;
  }

  private unwrap<T>(data: any, fallbackMsg: string): T {
    if (!data?.success) {
      throw new Error(typeof data?.result === 'string' ? data.result : fallbackMsg);
    }
    return data.result as T;
  }

  getTree(token: string): Observable<MenuAdminTree> {
    return this.http.get<any>(`${this.base(token)}/tree/${encodeURIComponent(token)}`).pipe(
      map((data) => this.unwrap<MenuAdminTree>(data, 'No se pudo cargar el árbol V2'))
    );
  }

  getCatalog(token: string): Observable<MenuAdminCatalog> {
    return this.http.get<any>(`${this.base(token)}/catalog/${encodeURIComponent(token)}`).pipe(
      map((data) => this.unwrap<MenuAdminCatalog>(data, 'No se pudo cargar el catálogo'))
    );
  }

  /** POST (no PUT): CORS de b-sso bloquea PUT/DELETE con Origin → 405. */
  renameFamily(token: string, id: number, body: { name?: string; description?: string; icon?: string; color?: string; enabled?: boolean }): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/family/${id}`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudo renombrar el cubo'); }));
  }

  renameGroup(token: string, id: number, body: { name?: string; icon?: string; enabled?: boolean }): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/group/${id}`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudo renombrar el grupo'); }));
  }

  renameItem(token: string, id: number, body: { title?: string; enabled?: boolean }): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/item/${id}`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudo renombrar la opción'); }));
  }

  reorder(
    token: string,
    body: { level: 'family' | 'group' | 'option'; parentId?: number; orderedIds: number[] }
  ): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/reorder`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudo reordenar'); }));
  }

  createFamily(
    token: string,
    body: { code: string; name: string; description?: string; icon?: string; color?: string; sortOrder?: number }
  ): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/family`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudo crear el cubo'); }));
  }

  createGroup(
    token: string,
    body: { familyId: number; code: string; name: string; icon?: string; sortOrder?: number }
  ): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/group`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudo crear el grupo'); }));
  }

  linkOption(
    token: string,
    body: { groupId: number; menuItemId: number; sortOrder?: number; moduleId?: number; path?: string }
  ): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/link-option`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudo enlazar la opción'); }));
  }

  unlinkOption(token: string, groupId: number, menuItemId: number): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/unlink-option`, {
        groupId,
        menuItemId,
      })
      .pipe(map((data) => { this.unwrap(data, 'No se pudo quitar la opción del grupo'); }));
  }

  setOptionRoles(token: string, body: { menuItemId: number; roleIds: number[] }): Observable<void> {
    return this.http
      .post<any>(`${this.base(token)}/${encodeURIComponent(token)}/item-roles`, body)
      .pipe(map((data) => { this.unwrap(data, 'No se pudieron guardar los roles'); }));
  }
}
