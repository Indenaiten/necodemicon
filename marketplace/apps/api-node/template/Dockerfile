FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT={{neco.puerto}}
COPY package.json ./
COPY src ./src
USER node
EXPOSE {{neco.puerto}}
HEALTHCHECK CMD wget -qO- http://127.0.0.1:$PORT/health || exit 1
CMD ["node", "src/server.js"]
