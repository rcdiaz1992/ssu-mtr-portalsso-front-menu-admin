# Menú portal — V1 / V2

## Dónde configurar

| Qué | Archivo |
|-----|---------|
| Default V1/V2, toggle, URL del catálogo | `src/app/config/menu/menu.config.ts` |
| Rutas nativas Angular (`PORTAL_ROUTE`, convivencia V1) | `src/app/config/menu/portal-native-routes.ts` |
| **Agregar / quitar / ordenar opciones V2** | `src/assets/data/menu-v2-catalog.json` |
| Lógica de match SSO ↔ catálogo | `src/app/data/menu-v2.adapter.ts` |

## V1 vs V2

- **V1**: no necesita catálogo. Muestra el árbol que devuelve el SSO (permisos + URLs).
- **V2**: usa el **mismo** árbol SSO, pero solo muestra lo que esté listado en el catálogo, agrupado por familias.

### Opciones nativas del portal (`PORTAL_ROUTE`)

Pantallas Angular del shell (ej. `/portal/menu-admin`) no viven en un WAR iframe.

- **V2**: b-sso manda `portal://…` → el home navega al router.
- **V1**: el SSO envuelve `menus.url` en `%ip`+módulo; el home detecta el path corto
  (mapa en `portal-native-routes.ts`) y navega igual. El resto de módulos sigue en iframe.

Al crear una opción nativa nueva: agregar la clave en `PORTAL_NATIVE_ROUTES` y usar ese mismo
valor en `menus.url` / `menu_target.path`.

Si una opción existe en SSO pero **no** está en el JSON V2:

- aparece en V1 siempre (si el usuario tiene permiso);
- en V2 cae en «Otros (según sesión)» (si `showUnmappedAsOtros` está activo), o no se ve en su familia hasta que la agregues al catálogo.

## Cómo agregar una opción a V2

1. Confirmá que la opción ya existe en el **SSO** (el usuario la ve en V1). Anotá el título exacto y, si podés, el `id` numérico del nodo.
2. Abrí `src/assets/data/menu-v2-catalog.json`.
3. Ubica la **familia** y el **menú** donde debe vivir (o creá menú/familia nuevos).
4. Agregá un objeto en `options`:

```json
{
  "id": "control:fiscalizacion:bandeja",
  "name": "Bandeja Fiscalización",
  "orden": 10,
  "ssoId": "12345",
  "matchNames": ["Bandeja Fiscalización", "BANDEJA FISCALIZACION"],
  "matchUrl": "/sfj-mfi-fiscalizacion-front"
}
```

### Campos

| Campo | Obligatorio | Uso |
|-------|-------------|-----|
| `id` | sí | Id estable del catálogo (no tiene que ser el id SSO). |
| `name` | sí | Texto visible en V2. También se usa para match por título si no hay `ssoId`. |
| `orden` | sí | Orden dentro del menú (menor = primero). |
| `ssoId` | recomendado | Id numérico del nodo SSO → match más fiable. |
| `matchNames` | opcional | Alias de título para match (si el SSO cambia el texto). |
| `matchUrl` | opcional | Subcadena de la URL del módulo SSO. |

### Prioridad de match (adapter)

1. `ssoId` → id del nodo SSO  
2. `id` del catálogo si coincide con id SSO  
3. `name` / `matchNames` (normalizado, sin acentos)  
4. `matchUrl` (si la URL del nodo la contiene)

Si **ninguno** matchea, la opción no aparece en esa familia (aunque el SSO la tenga). Revisá título/`ssoId` o mirá «Otros».

## Crear un menú o familia nueva

Dentro de `families[]`:

```json
{
  "id": "mi-familia",
  "name": "Mi familia",
  "desc": "Descripción corta",
  "color": "#1f6fb2",
  "icon": "file-search",
  "menus": [
    {
      "id": "mi-familia-m0",
      "name": "Mi menú",
      "options": []
    }
  ]
}
```

Luego agregá `options` como arriba. Iconos: ver mapa en `menu-v2.adapter.ts` (`ICON_MAP`).

## Checklist rápido

- [ ] La opción se ve en **V1** con el usuario de prueba.
- [ ] Entrada agregada en `menu-v2-catalog.json` (familia/menú correctos).
- [ ] Preferí `ssoId` o `matchNames` si el título SSO es inestable.
- [ ] Recargá el portal y probá en **V2** (hard refresh si el JSON quedó cacheado).
