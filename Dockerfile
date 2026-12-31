# ボウリング ラボ — the service (docs/SERVICE.md). No npm packages: Node's own http, sqlite and crypto.
FROM node:22-slim
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data TRUST_PROXY=1
WORKDIR /app
# only what the server sends or runs (the allowlist in server/app.js); research notes, tests and images stay out
COPY package.json index.html admin.html ball-motion.js lane-sim.js kegel-patterns.js oil-pattern-difficulty.js pdf-import.js ./
COPY css ./css
COPY js ./js
COPY vendor ./vendor
COPY server ./server
COPY legal ./legal
# the demo shop of a test environment (APP_ENV=staging; never loaded in production)
COPY tests/fixtures ./tests/fixtures
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "server/index.js"]
