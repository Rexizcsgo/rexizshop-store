FROM node:24-slim

WORKDIR /app

# Install server dependencies
COPY server/package*.json ./server/
RUN npm --prefix server ci --omit=dev

# Install client dependencies & build React frontend
COPY client/package*.json ./client/
RUN npm --prefix client ci

COPY client ./client
RUN npm --prefix client run build

# Copy server source
COPY server ./server

# Default persistent data directory (mount Railway Volume at /data and set DATA_DIR=/data)
RUN mkdir -p /data/uploads

ENV NODE_ENV=production
ENV DATA_DIR=/data
EXPOSE 3002

CMD ["node", "server/index.js"]
