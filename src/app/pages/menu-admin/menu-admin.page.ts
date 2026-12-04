import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  MenuAdminCatalog,
  MenuAdminCatalogItem,
  MenuAdminFamily,
  MenuAdminGroup,
  MenuAdminModule,
  MenuAdminOption,
  MenuAdminRole,
  MenuAdminService,
} from '../../services/menu-admin.service';
import { SumaSessionService } from '../../services/suma-session.service';

@Component({
  selector: 'app-menu-admin',
  templateUrl: './menu-admin.page.html',
  styleUrls: ['./menu-admin.page.scss'],
  standalone: false,
})
export class MenuAdminPage implements OnInit {
  families: MenuAdminFamily[] = [];
  catalogItems: MenuAdminCatalogItem[] = [];
  modules: MenuAdminModule[] = [];
  roles: MenuAdminRole[] = [];
  loading = false;
  saving = false;
  error = '';
  okMsg = '';
  openFamilyId: number | null = null;
  openGroupId: number | null = null;
  rolesForOptionId: number | null = null;
  roleFilter = '';
  draftRoleIds: number[] = [];

  newFamily = { code: '', name: '', icon: 'box', color: '#1f6fb2' };
  newGroup = { code: '', name: '', icon: 'folder' };
  linkForm: {
    menuItemId: number | null;
    moduleId: number | null;
    path: string;
    itemQuery: string;
  } = { menuItemId: null, moduleId: null, path: '', itemQuery: '' };

  constructor(
    private menuAdmin: MenuAdminService,
    private session: SumaSessionService,
    private router: Router
  ) {}

  ngOnInit(): void {
    if (!this.session.token) {
      this.router.navigateByUrl('/login');
      return;
    }
    this.reload();
  }

  back(): void {
    this.router.navigateByUrl('/portal');
  }

  reload(): void {
    const token = this.session.token;
    if (!token) return;
    this.loading = true;
    this.error = '';
    this.okMsg = '';
    this.menuAdmin.getTree(token).subscribe({
      next: (tree) => {
        this.families = tree?.families || [];
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.error = String(err?.message || err || 'Error al cargar');
      },
    });
    this.menuAdmin.getCatalog(token).subscribe({
      next: (cat: MenuAdminCatalog) => {
        this.catalogItems = cat?.items || [];
        this.modules = cat?.modules || [];
        this.roles = cat?.roles || [];
      },
      error: () => {
        /* catálogo opcional si el WAR aún no tiene fase 2 */
      },
    });
  }

  toggleFamily(id: number): void {
    this.openFamilyId = this.openFamilyId === id ? null : id;
    this.openGroupId = null;
    this.rolesForOptionId = null;
  }

  toggleGroup(id: number): void {
    this.openGroupId = this.openGroupId === id ? null : id;
    this.rolesForOptionId = null;
  }

  filteredItems(): MenuAdminCatalogItem[] {
    const q = (this.linkForm.itemQuery || '').trim().toLowerCase();
    const list = this.catalogItems || [];
    if (!q) return list.slice(0, 80);
    return list
      .filter(
        (it) =>
          (it.title || '').toLowerCase().includes(q) ||
          String(it.legacyMenuId || '').includes(q) ||
          String(it.id).includes(q)
      )
      .slice(0, 80);
  }

  filteredRoles(): MenuAdminRole[] {
    const q = (this.roleFilter || '').trim().toLowerCase();
    if (!q) return this.roles;
    return this.roles.filter(
      (r) =>
        (r.nombreRole || '').toLowerCase().includes(q) ||
        (r.descripcion || '').toLowerCase().includes(q)
    );
  }

  roleName(id: number): string {
    return this.roles.find((r) => r.id === id)?.nombreRole || String(id);
  }

  private withToken(fn: (token: string) => void): void {
    const token = this.session.token;
    if (!token) {
      this.error = 'Sin sesión';
      return;
    }
    fn(token);
  }

  saveFamilyName(fam: MenuAdminFamily): void {
    const name = (fam.name || '').trim();
    if (!name) return;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.renameFamily(token, fam.id, { name, color: fam.color, icon: fam.icon }).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = `Cubo «${name}» actualizado`;
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
        },
      });
    });
  }

  saveGroupName(group: MenuAdminGroup): void {
    const name = (group.name || '').trim();
    if (!name) return;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.renameGroup(token, group.id, { name }).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = `Grupo «${name}» actualizado`;
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
        },
      });
    });
  }

  saveOptionTitle(opt: MenuAdminOption): void {
    const title = (opt.title || '').trim();
    if (!title) return;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.renameItem(token, opt.id, { title }).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = `Opción «${title}» actualizada`;
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
        },
      });
    });
  }

  moveFamily(index: number, dir: -1 | 1): void {
    const j = index + dir;
    if (j < 0 || j >= this.families.length) return;
    const copy = [...this.families];
    [copy[index], copy[j]] = [copy[j], copy[index]];
    this.families = copy;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.reorder(token, { level: 'family', orderedIds: this.families.map((f) => f.id) }).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = 'Orden de cubos guardado';
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  moveGroup(fam: MenuAdminFamily, index: number, dir: -1 | 1): void {
    const j = index + dir;
    if (j < 0 || j >= fam.groups.length) return;
    const copy = [...fam.groups];
    [copy[index], copy[j]] = [copy[j], copy[index]];
    fam.groups = copy;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.reorder(token, { level: 'group', orderedIds: fam.groups.map((g) => g.id) }).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = 'Orden de grupos guardado';
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  moveOption(group: MenuAdminGroup, index: number, dir: -1 | 1): void {
    const j = index + dir;
    if (j < 0 || j >= group.options.length) return;
    const copy = [...group.options];
    [copy[index], copy[j]] = [copy[j], copy[index]];
    group.options = copy;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin
        .reorder(token, {
          level: 'option',
          parentId: group.id,
          orderedIds: group.options.map((o) => o.id),
        })
        .subscribe({
          next: () => {
            this.saving = false;
            this.okMsg = 'Orden de opciones guardado';
          },
          error: (err) => {
            this.saving = false;
            this.error = String(err?.message || err);
            this.reload();
          },
        });
    });
  }

  createFamily(): void {
    const code = this.newFamily.code.trim();
    const name = this.newFamily.name.trim();
    if (!code || !name) {
      this.error = 'Código y nombre del cubo son obligatorios';
      return;
    }
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin
        .createFamily(token, {
          code,
          name,
          icon: this.newFamily.icon || 'box',
          color: this.newFamily.color || '#1f6fb2',
          sortOrder: (this.families.length + 1) * 10,
        })
        .subscribe({
          next: () => {
            this.saving = false;
            this.newFamily = { code: '', name: '', icon: 'box', color: '#1f6fb2' };
            this.okMsg = 'Cubo creado';
            this.reload();
          },
          error: (err) => {
            this.saving = false;
            this.error = String(err?.message || err);
          },
        });
    });
  }

  createGroup(fam: MenuAdminFamily): void {
    const code = this.newGroup.code.trim();
    const name = this.newGroup.name.trim();
    if (!code || !name) {
      this.error = 'Código y nombre del grupo son obligatorios';
      return;
    }
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin
        .createGroup(token, {
          familyId: fam.id,
          code,
          name,
          icon: this.newGroup.icon || 'folder',
          sortOrder: (fam.groups.length + 1) * 10,
        })
        .subscribe({
          next: () => {
            this.saving = false;
            this.newGroup = { code: '', name: '', icon: 'folder' };
            this.okMsg = 'Grupo creado';
            this.reload();
          },
          error: (err) => {
            this.saving = false;
            this.error = String(err?.message || err);
          },
        });
    });
  }

  linkOption(group: MenuAdminGroup): void {
    if (!this.linkForm.menuItemId) {
      this.error = 'Elegí una opción del catálogo';
      return;
    }
    this.withToken((token) => {
      this.saving = true;
      const body: {
        groupId: number;
        menuItemId: number;
        sortOrder: number;
        moduleId?: number;
        path?: string;
      } = {
        groupId: group.id,
        menuItemId: this.linkForm.menuItemId!,
        sortOrder: (group.options.length + 1) * 10,
      };
      if (this.linkForm.moduleId) {
        body.moduleId = this.linkForm.moduleId;
        body.path = (this.linkForm.path || '').trim();
      }
      this.menuAdmin.linkOption(token, body).subscribe({
        next: () => {
          this.saving = false;
          this.linkForm = { menuItemId: null, moduleId: null, path: '', itemQuery: '' };
          this.okMsg = 'Opción enlazada al grupo';
          this.reload();
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
        },
      });
    });
  }

  unlinkOption(group: MenuAdminGroup, opt: MenuAdminOption): void {
    if (!confirm(`¿Quitar «${opt.title}» del grupo «${group.name}»?`)) return;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.unlinkOption(token, group.id, opt.id).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = 'Opción quitada del grupo';
          this.reload();
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
        },
      });
    });
  }

  openRoles(opt: MenuAdminOption): void {
    this.rolesForOptionId = this.rolesForOptionId === opt.id ? null : opt.id;
    this.draftRoleIds = [...(opt.roleIds || [])];
    this.roleFilter = '';
  }

  toggleDraftRole(roleId: number): void {
    if (this.draftRoleIds.includes(roleId)) {
      this.draftRoleIds = this.draftRoleIds.filter((id) => id !== roleId);
    } else {
      this.draftRoleIds = [...this.draftRoleIds, roleId];
    }
  }

  saveRoles(opt: MenuAdminOption): void {
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.setOptionRoles(token, { menuItemId: opt.id, roleIds: this.draftRoleIds }).subscribe({
        next: () => {
          this.saving = false;
          opt.roleIds = [...this.draftRoleIds];
          this.okMsg = `Roles de «${opt.title}» guardados (${this.draftRoleIds.length})`;
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
        },
      });
    });
  }
}
