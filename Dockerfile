# One image serves the API and the built web app on one address.
# No secrets are baked in; every setting comes from environment variables.

FROM node:24-slim AS build
WORKDIR /repo
COPY . .
RUN npm ci --ignore-scripts
RUN npm run build -w @freight-desk/shared -w @freight-desk/app

FROM node:24-slim
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=3000 LOCAL_STORAGE_DIR=/data
WORKDIR /repo
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/app/package.json apps/app/
COPY apps/site/package.json apps/site/
COPY packages/shared/package.json packages/shared/
COPY tests/e2e/package.json tests/e2e/
RUN npm ci --omit=dev -w @freight-desk/api --ignore-scripts
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/app/dist apps/app/dist
COPY database/migrations database/migrations
COPY database/excel database/excel
COPY apps/api/src apps/api/src
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
# Migrations are safe to repeat, so every start brings the database up to date first.
CMD ["sh", "-c", "node --experimental-strip-types apps/api/src/scripts/migrate.ts && node --experimental-strip-types apps/api/src/index.ts"]
