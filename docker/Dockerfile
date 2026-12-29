# The image people run. It is made from the folder that ./dev build leaves in out/, and compiles nothing:
#
#   docker build -t arrtery -f docker/Dockerfile --build-context docker=docker out/arrtery-0.1.0-linux-x86_64
#
# docs/install.md says how it is used, and docker/compose.yaml shows it with a media server.
FROM debian:13-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates libcurl4t64 tzdata \
 && rm -rf /var/lib/apt/lists/* /var/log/apt /var/log/dpkg.log /var/cache/ldconfig/aux-cache

COPY . /app/
COPY --from=docker --chmod=755 arrtery.sh /usr/local/bin/arrtery

# Everything arrtery knows is in /config. /media is only where choosing a folder begins: see docs/folders.md.
RUN install -d -o 1000 -g 1000 -m 700 /config && install -d /media
VOLUME /config
ENV ARRTERY_CLIENT_HOME=/config/cli ARRTERY_HOME=/config ARRTERY_MEDIA=/media ARRTERY_IMAGE=1
EXPOSE 4747

HEALTHCHECK --interval=30s --timeout=10s --start-period=60s --start-interval=2s CMD ["arrtery", "check", "--alive"]
ENTRYPOINT ["arrtery"]
CMD ["serve"]

ARG VERSION=unknown COMMIT=unknown
LABEL org.opencontainers.image.title="arrtery" \
      org.opencontainers.image.description="Finds films and shows, downloads them, files them, and knows whether they were watched" \
      org.opencontainers.image.source="https://github.com/codythatsme/arrtery" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="$VERSION" \
      org.opencontainers.image.revision="$COMMIT"
