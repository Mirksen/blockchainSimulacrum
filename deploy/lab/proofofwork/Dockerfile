# Complete reviewed runtime; build web/dist with the same revision before this image.
FROM node:24.24.0-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
ARG SOURCE_REVISION
LABEL org.opencontainers.image.source="https://github.com/Mirksen/blockchainSimulacrum" \
      org.opencontainers.image.revision="${SOURCE_REVISION}"
WORKDIR /app
COPY --chown=1000:1000 server/package.json /app/package.json
COPY --chown=1000:1000 server/src/ /app/src/
COPY --chown=1000:1000 server/data/ /app/data/
# The server imports ../../shared/ from /app/src, as from server/src in the repository.
COPY --chown=1000:1000 shared/ /shared/
COPY --chown=1000:1000 web/dist/ /static/
ENV NODE_ENV=production PORT=8080 DB_PATH=/data/leaderboard.sqlite STATIC_DIR=/static
USER 1000:1000
CMD ["node", "src/main.js"]
