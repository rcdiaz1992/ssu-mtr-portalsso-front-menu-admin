'use strict';

/**
 * Mapea la rama GitFlow → configuración Angular (sin abreviaturas).
 *
 *   rama GitLab     →  ng --configuration
 *   ---------------    -------------------
 *   dev | develop   →  desa
 *   test | cali     →  cali
 *   pre             →  pre
 *   main | master   →  production
 *
 * Usado por el Dockerfile: `npm run build:ci`
 * (CI debe pasar --build-arg CI_COMMIT_BRANCH=$CI_COMMIT_BRANCH).
 */
const { execSync } = require('child_process');

const BRANCH_TO_CONFIGURATION = {
  develop: 'desa',
  dev: 'desa',
  desa: 'desa',
  test: 'cali',
  cali: 'cali',
  pre: 'pre',
  main: 'production',
  master: 'production',
  production: 'production',
};

const branch = String(process.env.CI_COMMIT_BRANCH || '').trim();
const override = String(
  process.env.NG_BUILD_CONFIGURATION || process.env.NG_BUILD_CONFIG || ''
).trim();

let configuration = BRANCH_TO_CONFIGURATION[branch];

if (!configuration) {
  if (override && BRANCH_TO_CONFIGURATION[override]) {
    configuration = BRANCH_TO_CONFIGURATION[override];
  } else if (override) {
    // Nombre exacto de angular.json: desa | cali | pre | production
    configuration = override;
  } else {
    console.log(
      `Rama '${branch || '(vacía)'}' no mapeada; usando configuración desa.`
    );
    configuration = 'desa';
  }
}

console.log(
  `CI build: rama='${branch || '(default)'}' → ng build --configuration ${configuration}`
);
execSync(`npx ng build --configuration ${configuration}`, { stdio: 'inherit' });
