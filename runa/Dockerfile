# Official Twenty image + the compiled files our patches change. Frontend,
# node_modules and DB migrations stay exactly as Twenty released them.
ARG TWENTY_VERSION=latest
FROM twentycrm/twenty:${TWENTY_VERSION}
ARG RUNA_REVISION=unknown
COPY --chown=1000 runa/.overlay/ /app/packages/twenty-server/dist/
LABEL com.runacap.revision=${RUNA_REVISION}
LABEL org.opencontainers.image.source=https://github.com/RunaCapital/twenty
