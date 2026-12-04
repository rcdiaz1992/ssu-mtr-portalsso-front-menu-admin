import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  CdkDragDrop,
  moveItemInArray,
  transferArrayItem,
} from '@angular/cdk/drag-drop';
import { menuV2IconClass } from '../../data/menu-v2.adapter';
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
  openFamilyIds = new Set<number>();
  openGroupIds = new Set<number>();
  rolesForOptionId: number | null = null;
  roleFilter = '';
  draftRoleIds: number[] = [];
  /** Destino de reparentado por optionId → groupId */
  moveDraft: Record<number, number | null> = {};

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

  iconOf(fam: MenuAdminFamily): string {
    return menuV2IconClass(fam.icon);
  }

  groupCountLabel(n: number): string {
    return n === 1 ? '1 menú' : `${n} menús`;
  }

  isFamilyOpen(id: number): boolean {
    return this.openFamilyIds.has(id);
  }

  isGroupOpen(id: number): boolean {
    return this.openGroupIds.has(id);
  }

  toggleFamily(id: number): void {
    const next = new Set(this.openFamilyIds);
    if (next.has(id)) {
      next.delete(id);
      const closed = new Set(this.openGroupIds);
      const fam = this.families.find((f) => f.id === id);
      for (const g of fam?.groups || []) closed.delete(g.id);
      this.openGroupIds = closed;
      this.rolesForOptionId = null;
    } else {
      next.add(id);
    }
    this.openFamilyIds = next;
  }

  toggleGroup(id: number): void {
    const next = new Set(this.openGroupIds);
    if (next.has(id)) {
      next.delete(id);
      this.rolesForOptionId = null;
    } else {
      next.add(id);
    }
    this.openGroupIds = next;
  }

  expandAll(): void {
    this.openFamilyIds = new Set(this.families.map((f) => f.id));
    this.openGroupIds = new Set(this.families.flatMap((f) => (f.groups || []).map((g) => g.id)));
  }

  collapseAll(): void {
    this.openFamilyIds = new Set();
    this.openGroupIds = new Set();
    this.rolesForOptionId = null;
  }

  otherGroupTargets(excludeGroupId: number): { groupId: number; groupName: string; familyName: string }[] {
    const out: { groupId: number; groupName: string; familyName: string }[] = [];
    for (const fam of this.families) {
      for (const g of fam.groups || []) {
        if (g.id === excludeGroupId) continue;
        out.push({ groupId: g.id, groupName: g.name, familyName: fam.name });
      }
    }
    return out;
  }

  setMoveDraft(optionId: number, groupId: number | null): void {
    this.moveDraft = { ...this.moveDraft, [optionId]: groupId };
  }

  /** Ids de listas CDK conectadas para arrastrar opciones entre grupos. */
  optionDropListIds(): string[] {
    return this.families.flatMap((f) => (f.groups || []).map((g) => this.optionListId(g.id)));
  }

  optionListId(groupId: number): string {
    return `opts-${groupId}`;
  }

  dropFamily(ev: CdkDragDrop<MenuAdminFamily[]>): void {
    if (ev.previousIndex === ev.currentIndex) return;
    moveItemInArray(this.families, ev.previousIndex, ev.currentIndex);
    this.persistFamilyOrder();
  }

  dropGroup(ev: CdkDragDrop<MenuAdminGroup[]>, fam: MenuAdminFamily): void {
    if (ev.previousIndex === ev.currentIndex) return;
    moveItemInArray(fam.groups, ev.previousIndex, ev.currentIndex);
    this.persistGroupOrder(fam);
  }

  dropOption(ev: CdkDragDrop<MenuAdminOption[]>, toGroup: MenuAdminGroup): void {
    if (ev.previousContainer === ev.container) {
      if (ev.previousIndex === ev.currentIndex) return;
      moveItemInArray(toGroup.options, ev.previousIndex, ev.currentIndex);
      this.persistOptionOrder(toGroup);
      return;
    }
    const fromGroupId = Number(String(ev.previousContainer.id).replace(/^opts-/, ''));
    const fromGroup = this.families
      .flatMap((f) => f.groups || [])
      .find((g) => g.id === fromGroupId);
    transferArrayItem(ev.previousContainer.data, ev.container.data, ev.previousIndex, ev.currentIndex);
    const moved = toGroup.options[ev.currentIndex];
    if (!moved || !fromGroup) {
      this.reload();
      return;
    }
    this.persistReparentAndOrders(fromGroup, toGroup, moved);
  }

  private persistFamilyOrder(): void {
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.reorder(token, { level: 'family', orderedIds: this.families.map((f) => f.id) }).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = 'Orden de cubos guardado en BD';
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  private persistGroupOrder(fam: MenuAdminFamily): void {
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.reorder(token, { level: 'group', orderedIds: fam.groups.map((g) => g.id) }).subscribe({
        next: () => {
          this.saving = false;
          this.okMsg = 'Orden de grupos guardado en BD';
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  private persistOptionOrder(group: MenuAdminGroup): void {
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
            this.okMsg = 'Orden de opciones guardado en BD';
          },
          error: (err) => {
            this.saving = false;
            this.error = String(err?.message || err);
            this.reload();
          },
        });
    });
  }

  private persistReparentAndOrders(
    fromGroup: MenuAdminGroup,
    toGroup: MenuAdminGroup,
    opt: MenuAdminOption
  ): void {
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.unlinkOption(token, fromGroup.id, opt.id).subscribe({
        next: () => {
          this.menuAdmin
            .linkOption(token, {
              groupId: toGroup.id,
              menuItemId: opt.id,
              sortOrder: (Math.max(0, toGroup.options.findIndex((o) => o.id === opt.id)) + 1) * 10,
              moduleId: opt.moduleId,
              path: opt.path,
            })
            .subscribe({
              next: () => {
                this.menuAdmin
                  .reorder(token, {
                    level: 'option',
                    parentId: toGroup.id,
                    orderedIds: toGroup.options.map((o) => o.id),
                  })
                  .subscribe({
                    next: () => {
                      this.saving = false;
                      this.okMsg = `«${opt.title}» movida a «${toGroup.name}» (persistido)`;
                    },
                    error: () => {
                      this.saving = false;
                      this.okMsg = `«${opt.title}» movida (orden parcial)`;
                      this.reload();
                    },
                  });
              },
              error: (err) => {
                this.saving = false;
                this.error = String(err?.message || err);
                this.reload();
              },
            });
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
          this.reload();
        },
      });
    });
  }

  reparentOption(fromGroup: MenuAdminGroup, opt: MenuAdminOption): void {
    const toGroupId = this.moveDraft[opt.id];
    if (!toGroupId || toGroupId === fromGroup.id) {
      this.error = 'Elegí otra rama (grupo) destino';
      return;
    }
    const dest = this.families
      .flatMap((f) => f.groups || [])
      .find((g) => g.id === toGroupId);
    if (!dest) {
      this.error = 'Grupo destino no encontrado';
      return;
    }
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin.unlinkOption(token, fromGroup.id, opt.id).subscribe({
        next: () => {
          this.menuAdmin
            .linkOption(token, {
              groupId: toGroupId,
              menuItemId: opt.id,
              sortOrder: ((dest.options || []).length + 1) * 10,
              moduleId: opt.moduleId,
              path: opt.path,
            })
            .subscribe({
              next: () => {
                this.saving = false;
                this.moveDraft = { ...this.moveDraft, [opt.id]: null };
                this.okMsg = `«${opt.title}» movida a «${dest.name}»`;
                this.openFamilyIds = new Set([...this.openFamilyIds, ...this.families.filter((f) => f.groups?.some((g) => g.id === toGroupId)).map((f) => f.id)]);
                this.openGroupIds = new Set([...this.openGroupIds, toGroupId]);
                this.reload();
              },
              error: (err) => {
                this.saving = false;
                this.error = String(err?.message || err);
                this.reload();
              },
            });
        },
        error: (err) => {
          this.saving = false;
          this.error = String(err?.message || err);
        },
      });
    });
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
