FROM node:24-alpine AS builder
WORKDIR /app

# Build frontend
COPY frontend/package*.json ./frontend/
RUN npm --prefix frontend ci
COPY frontend ./frontend
RUN npm --prefix frontend run build

# Build backend
COPY backend/package*.json ./backend/
RUN npm --prefix backend ci
COPY backend ./backend
RUN npm --prefix backend run build

FROM node:24-alpine
WORKDIR /app/backend
ENV NODE_ENV=production
ENV PORT=4000
ENV DB_DRIVER=auto

COPY --from=builder /app/backend/package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/backend/src ./src
COPY --from=builder /app/frontend/dist ../frontend/dist

EXPOSE 4000
CMD ["node", "dist/server.js"]
