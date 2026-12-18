# syntax=docker/dockerfile:1.14.0
ARG BUILDPLATFORM=linux/amd64

# What is built: one source of truth, used for the checkout AND the labels of the final image.
# COMMIT must be a full commit SHA (checked after the checkout).
ARG SOURCE=https://github.com/inbo/vbp-specieslist-webapp.git
# Branch develop-vbp
ARG COMMIT=6d20a0dda83b0d9940f448bff02e8a304abb86a9
# App version at COMMIT (build.gradle), used for the war name and the labels
ARG APP_VERSION=5.4.0-SNAPSHOT

# Security patch releases of libraries (pac4j 5.7, Jackson, Netty, Bouncy Castle, ...)
# are set in docker/gradle/init.gradle
FROM --platform=${BUILDPLATFORM} custom-gradle AS builder

ARG SOURCE
ARG COMMIT

WORKDIR /project
# Full clone (not shallow): COMMIT does not have to be a branch head
RUN git clone -q ${SOURCE} . \
  && git checkout -q ${COMMIT} \
  && test "$(git rev-parse HEAD)" = "${COMMIT}"

COPY resources.xml ./grails-app/conf/spring/resources.xml

RUN --mount=type=cache,target=/gradle-cache,ro \
  gradle build assemble \
  -x test -x integrationTest

# Copy dependencies to shared read-only cache
RUN --mount=type=cache,target=/gradle-cache,sharing=locked \
  rsync -a /home/gradle/.gradle/caches/modules-2 /gradle-cache \
  && rm /gradle-cache/modules-2/*.lock && rm /gradle-cache/modules-2/gc.properties

RUN ls -la /project/build/libs

FROM amazoncorretto:17.0.21-al2023-headless@sha256:125c6992b9e3a8cfb1ce51a0c8aef174d04376f2cf85b969caef7db354c649a6

COPY --from=builder /opt/opentelemetry-agent /opt/opentelemetry-agent

# Default based on repo structure, can be overridden at runtime
ENV SPRING_CONFIG_ADDITIONAL-LOCATION="file:/config/common/common.yml,file:/config/species-list/species-list.yml"
# Symlink to i18n files location, unfortunately hard-coded at docker image build time
RUN mkdir -p /opt/atlas/i18n \
  && ln -s /config/species-list/i18n/crowdin /opt/atlas/i18n/specieslist-webapp \
  && mkdir -p /var/opt/atlas/i18n \
  && ln -s /config/species-list/i18n/override /var/opt/atlas/i18n/specieslist-webapp

ARG SOURCE
ARG COMMIT
ARG APP_VERSION
LABEL org.opencontainers.image.source=${SOURCE}
LABEL org.opencontainers.image.revision=${COMMIT}
LABEL org.opencontainers.image.version=${APP_VERSION}

COPY --from=builder /project/build/libs/specieslist-webapp-${APP_VERSION}.war /species-list.war

HEALTHCHECK CMD curl --fail --silent http://localhost:8080/species-list/actuator/health || exit 1

ENTRYPOINT ["sh", "-c", "java ${JAVA_OPTS} -jar /species-list.war"]

RUN mkdir /data
RUN chown 1000:1000 /data
VOLUME /data

RUN mkdir /catalina
RUN chown 1000:1000 /catalina
VOLUME /catalina
ENV CATALINA_BASE=/catalina

USER 1000:1000
