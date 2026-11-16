'use strict';

/**
 * Mapea la rama GitLab → configuración Angular.
 * Usado por el Dockerfile (`npm run build:ci`) en pipelines ci-suma2.
 */
const { execSync } = require('child_process');

const RAMA_A_CONFIG = {
  develop: 'desa',
  dev: 'desa',
  desa: 'desa',
  test: 'cali',
  cali: 'cali',
  pre: 'pre',
  prod: 'production',
  production: 'production',
  master: 'production',
  main: 'production',
};

const branch = process.env.CI_COMMIT_BRANCH || process.env.NG_BUILD_CONFIG || 'develop';
let config = RAMA_A_CONFIG[branch];

if (!config) {
  if (process.env.NG_BUILD_CONFIG && !RAMA_A_CONFIG[process.env.NG_BUILD_CONFIG]) {
    config = process.env.NG_BUILD_CONFIG;
  } else if (process.env.NG_BUILD_CONFIG && RAMA_A_CONFIG[process.env.NG_BUILD_CONFIG]) {
    config = RAMA_A_CONFIG[process.env.NG_BUILD_CONFIG];
  } else {
    console.log(`Rama '${branch}' no mapeada; usando configuración desa.`);
    config = 'desa';
  }
}

console.log(`CI build: rama='${branch}' → ng build --configuration ${config}`);
execSync(`npx ng build --configuration ${config}`, { stdio: 'inherit' });
