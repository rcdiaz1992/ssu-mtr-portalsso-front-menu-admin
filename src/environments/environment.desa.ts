export const environment = {
  production: true,
  environmentName: 'desarrollo',
  useMockAuth: false,
  api: 'http://10.0.2.36/api-demo-rest',
  api2: 'http://10.0.2.36/otro-api-rest',
  ssoApi: 'https://suma-dev.aduana.gob.bo/b-sso/rest',
  hostIp: 'https://suma-dev.aduana.gob.bo',
  legacyPortalHome: 'https://suma-dev.aduana.gob.bo/portal/index.html#/home',
  linkCryptoKey: 'suma-portal-link-v1',
  keycloakLogin: true,
  keycloakSumaSession: 'formulario',
  keycloak: {
    url: 'https://desa-login.aduana.gob.bo',
    realm: 'suma-auth',
    clientId: 'suma-portal-ux',
  },
};
