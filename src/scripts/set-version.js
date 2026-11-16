/**
 * Escribe versión en version-tag.ts (DOCKER_TAG) y version.ts (APP_VERSION).
 * En CI SUMA2 el pipeline puede sobrescribir version-tag.ts con tag/hash.
 * Wiki: https://wiki.aduana.gob.bo/es/suma2/configuracion-version
 */
const fs = require('fs');
const path = require('path');
const packageJson = require('../../package.json');

const version = packageJson.version;
const envDir = path.join(__dirname, '../environments');

fs.writeFileSync(
  path.join(envDir, 'version-tag.ts'),
  `/** Generado por set-version / pipeline CI. */\nexport const DOCKER_TAG = '${version}';\n`
);

fs.writeFileSync(
  path.join(envDir, 'version.ts'),
  `export const APP_VERSION: string = '${version}';\n`
);

console.log(`Versión ${version} escrita en version-tag.ts y version.ts`);
