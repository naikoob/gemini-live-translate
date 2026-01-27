# Stage 1: Build the React client
FROM node:20-slim AS client-builder
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install --no-package-lock
COPY client/ ./
RUN npm run build

# Stage 2: Build the Node.js server
FROM node:20-slim AS server-builder
WORKDIR /app/server
COPY server/package*.json ./
RUN npm install --no-package-lock
COPY server/ ./
RUN npm run build

# Stage 3: Production environment
FROM node:20-slim
WORKDIR /app

# Copy server build and dependencies
COPY --from=server-builder /app/server/dist ./server/dist
COPY --from=server-builder /app/server/package*.json ./server/
WORKDIR /app/server
RUN npm install --omit=dev --no-package-lock

# Copy client build
COPY --from=client-builder /app/client/dist /app/client/dist

# Expose port
EXPOSE 3000

# Start the server
CMD ["node", "dist/index.js"]
