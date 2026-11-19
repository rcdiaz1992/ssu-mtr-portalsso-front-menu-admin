# build
FROM registry.aduana.gob.bo/base/node:20.20.2 AS build
ENV NODE_OPTIONS=--max-old-space-size=4096
WORKDIR /app
# package.json + lock + postinstall script deben existir antes de npm install
COPY package*.json .npmrc ./
COPY scripts/ ./scripts/
RUN npm ci
COPY . .
# GitFlow → Angular: dev→desa | test→cali | pre→pre | main→production
ARG CI_COMMIT_BRANCH=dev
ENV CI_COMMIT_BRANCH=${CI_COMMIT_BRANCH}
RUN npm run build:ci

# image
FROM registry.aduana.gob.bo/base/nginx:1.0 AS production
COPY --from=build /app/dist /usr/share/nginx/html/suma-portal/
COPY --from=build /app/nginx.conf /etc/nginx/conf.d/default.conf
