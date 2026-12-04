import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import {
  MenuAdminFamily,
  MenuAdminGroup,
  MenuAdminOption,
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
  loading = false;
  saving = false;
  error = '';
  okMsg = '';
  openFamilyId: number | null = null;
  openGroupId: number | null = null;

  newFamily = { code: '', name: '', icon: 'box', color: '#1f6fb2' };
  newGroup = { code: '', name: '', icon: 'folder' };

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
  }

  toggleFamily(id: number): void {
    this.openFamilyId = this.openFamilyId === id ? null : id;
    this.openGroupId = null;
  }

  toggleGroup(id: number): void {
    this.openGroupId = this.openGroupId === id ? null : id;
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
    const tmp = copy[index];
    copy[index] = copy[j];
    copy[j] = tmp;
    this.families = copy;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin
        .reorder(token, { level: 'family', orderedIds: this.families.map((f) => f.id) })
        .subscribe({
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
    const tmp = copy[index];
    copy[index] = copy[j];
    copy[j] = tmp;
    fam.groups = copy;
    this.withToken((token) => {
      this.saving = true;
      this.menuAdmin
        .reorder(token, { level: 'group', orderedIds: fam.groups.map((g) => g.id) })
        .subscribe({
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
    const tmp = copy[index];
    copy[index] = copy[j];
    copy[j] = tmp;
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
}
