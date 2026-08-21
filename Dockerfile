FROM node:24.14.0-alpine AS dependency-base

WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN apk add --no-cache python3 make g++

FROM dependency-base AS dependencies
RUN npm ci

FROM dependency-base AS production-dependencies
RUN npm ci --omit=dev && npm cache clean --force

FROM dependencies AS backend-build

COPY backend/tsconfig.json backend/tsconfig.build.json ./
COPY backend/src ./src
RUN npm run build

FROM node:24.14.0-alpine AS frontend-dependencies

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

FROM frontend-dependencies AS frontend-build

COPY frontend ./
RUN npm run build

FROM node:24.14.0-alpine AS runtime

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

WORKDIR /app/backend
RUN apk add --no-cache libstdc++
COPY backend/package.json backend/package-lock.json ./
COPY --from=production-dependencies /app/backend/node_modules ./node_modules
COPY --from=backend-build /app/backend/dist ./dist
COPY backend/drizzle ./drizzle
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist

RUN mkdir -p /data && chown node:node /data

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/health`).then((response) => { if (!response.ok) process.exit(1) }).catch(() => process.exit(1))"]

CMD ["npm", "start"]
