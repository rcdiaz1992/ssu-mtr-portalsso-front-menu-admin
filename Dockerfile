# Stage para build — wiki CI/CD Aduana (frontend PATH)
# https://wiki.aduana.gob.bo/es/manual/cicd
FROM registry.aduana.gob.bo/base/node:20.20.2 AS build
ENV NODE_OPTIONS=--max-old-space-size=4096
WORKDIR /app
COPY package*.json .npmrc ./
RUN npm install --force
COPY . .
# El include ci-suma2 puede no pasar --build-arg; default `dev` → configuration desa.
ARG CI_COMMIT_BRANCH=dev
ARG NG_BUILD_CONFIG=
ENV CI_COMMIT_BRANCH=${CI_COMMIT_BRANCH}
ENV NG_BUILD_CONFIG=${NG_BUILD_CONFIG}
RUN npm run build:ci

# Stage para prod — path = nombre del proyecto (deploy DESA)
FROM registry.aduana.gob.bo/base/nginx:1.0 AS production
COPY --from=build /app/dist/demo /usr/share/nginx/html/ssu-mtr-portalsso-front/
COPY --from=build /app/nginx.conf /etc/nginx/conf.d/default.conf
