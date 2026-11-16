# build
FROM registry.aduana.gob.bo/base/node:20.20.2 AS build
ENV NODE_OPTIONS=--max-old-space-size=4096
WORKDIR /app
COPY package*.json .npmrc ./
RUN npm ci
COPY . .
RUN npm run build

# image
FROM registry.aduana.gob.bo/base/nginx:1.0 AS production
COPY --from=build /app/dist/browser /usr/share/nginx/html/suma-portal/
COPY --from=build /app/nginx.conf /etc/nginx/conf.d/default.conf
