# syntax=docker/dockerfile:1.14.0
ARG BUILDPLATFORM=linux/amd64
# Single source of truth for what gets built and labelled (re-declared per stage)
# Stock ALA release 3.0.0 (no VBP fork)
ARG SOURCE=https://github.com/AtlasOfLivingAustralia/data-quality-filter-service
ARG COMMIT=53279ef22e005d44765f9efe768402b1c594f385

# Embedded Tomcat 9.0 and security patch releases of other libraries (pac4j 5.7, Jackson,
# Netty, Bouncy Castle, ...) are set in docker/gradle/init.gradle
FROM --platform=${BUILDPLATFORM} custom-gradle AS builder

ARG SOURCE
ARG COMMIT

WORKDIR /project
# Full clone (not shallow): COMMIT does not have to be a branch head
RUN git clone -q ${SOURCE} . \
  && git checkout -q ${COMMIT} \
  && test "$(git rev-parse HEAD)" = "${COMMIT}"

RUN --mount=type=cache,target=/gradle-cache,ro \
    gradle \
        build assemble \
        -x test

# Copy dependencies to shared read-only cache
RUN --mount=type=cache,target=/gradle-cache,sharing=locked \
    rsync -a /home/gradle/.gradle/caches/modules-2 /gradle-cache \
    && rm /gradle-cache/modules-2/*.lock && rm /gradle-cache/modules-2/gc.properties

# Pick the executable bootWar (not the -plain.war) without hard-coding the version
RUN set -e; \
    wars=$(find build/libs -maxdepth 1 -name 'data-quality-filter-service-*.war' ! -name '*-plain.war'); \
    [ "$(echo "${wars}" | grep -c .)" -eq 1 ] || { echo "Expected exactly one bootWar, found: ${wars}" >&2; ls -la build/libs >&2; exit 1; }; \
    cp ${wars} /data-quality-filter-service.war

FROM amazoncorretto:21.0.13-al2023-headless@sha256:51b9de15f321a9b54c5f1726db26139a244ab724a304b8c58ee0b5ca50be9611

ARG SOURCE
ARG COMMIT
LABEL org.opencontainers.image.source=${SOURCE}
LABEL org.opencontainers.image.revision=${COMMIT}

COPY --from=builder /opt/opentelemetry-agent /opt/opentelemetry-agent

# Default based on repo structure, can be overridden at runtime
ENV SPRING_CONFIG_ADDITIONAL-LOCATION="file:/config/common/common.yml,file:/config/data-quality-filter-service/data-quality-filter-service.yml"

COPY --from=builder /data-quality-filter-service.war /data-quality-filter-service.war

HEALTHCHECK CMD curl --fail --silent http://localhost:8080/data-quality-filter-service/actuator/health || exit 1

ENTRYPOINT ["sh", "-c", "java ${JAVA_OPTS} -jar /data-quality-filter-service.war"]

RUN mkdir /data
RUN chown 1000:1000 /data
VOLUME /data

RUN mkdir /catalina
RUN chown 1000:1000 /catalina
VOLUME /catalina
ENV CATALINA_BASE=/catalina

USER 1000:1000
