# syntax=docker/dockerfile:1.14.0
ARG BUILDPLATFORM=linux/amd64

# What is built: one source of truth, used for the checkout AND the labels of the final image.
# COMMIT must be a full commit SHA (checked after the checkout).
ARG SOURCE=https://github.com/inbo/vbp-spatial-service.git
# Branch develop-vbp
ARG COMMIT=06ce0705bbca9e292f111c70ab74ab4726ce4b2d
# App version at COMMIT (build.gradle), used for the war name and the labels
ARG APP_VERSION=3.2.0-SNAPSHOT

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

RUN --mount=type=cache,target=/gradle-cache,ro \
  gradle \
  build assemble \
  -x test -x integrationTest

# Copy dependencies to shared read-only cache
RUN --mount=type=cache,target=/gradle-cache,sharing=locked \
  rsync -a /home/gradle/.gradle/caches/modules-2 /gradle-cache/ \
  && rm /gradle-cache/modules-2/*.lock && rm /gradle-cache/modules-2/gc.properties

RUN ls -la /project/build/libs/

# Stays on 17: the sandbox runs pipelines.jar (Spark 3.4.0, supports up to Java 17) with this JVM
FROM amazoncorretto:17.0.21-al2023-headless@sha256:125c6992b9e3a8cfb1ce51a0c8aef174d04376f2cf85b969caef7db354c649a6

COPY --from=builder /opt/opentelemetry-agent /opt/opentelemetry-agent

# Default based on repo structure, can be overridden at runtime
ENV SPRING_CONFIG_ADDITIONAL-LOCATION="file:/config/common/common.yml,file:/config/spatial-service/spatial-service.yml"
# Symlink to i18n files location, unfortunately hard-coded at docker image build time
RUN mkdir -p /opt/atlas/i18n \
  && ln -s /config/spatial-service/i18n/crowdin /opt/atlas/i18n/spatial-service \
  && mkdir -p /var/opt/atlas/i18n \
  && ln -s /config/spatial-service/i18n/override /var/opt/atlas/i18n/spatial-service

# GDAL/PROJ from the Amazon Linux 2023 repositories (gdal310 pulls in proj)
# trivy:ignore:DS-0015  # using BuildKit dnf cache
RUN --mount=type=cache,target=/var/cache/dnf,sharing=locked \
  dnf -y install \
  gdal310 \
  unzip \
  shadow-utils

RUN mkdir -p /opt/vbp/pipelines/shp && \
  curl -f https://build.natuurdata.dev.inbo.be/spatial-service/pipelines-shapefiles.zip -o /opt/vbp/pipelines/shp/pipelines-shapefiles.zip && \
  unzip /opt/vbp/pipelines/shp/pipelines-shapefiles.zip -d /opt/vbp/pipelines/shp && \
  rm /opt/vbp/pipelines/shp/pipelines-shapefiles.zip

RUN mkdir -p /opt/vbp/spatial-service/libs \
  && curl -fL https://nexus.ala.org.au/repository/releases/au/org/ala/spatial/ala-aloc/1.0/ala-aloc-1.0.jar -o /opt/vbp/spatial-service/libs/aloc.jar \
  && curl -f https://build.natuurdata.dev.inbo.be/spatial-service/maxent.zip -o /tmp/maxent.zip \
  && unzip -j /tmp/maxent.zip maxent/maxent.jar -d /opt/vbp/spatial-service/libs \
  && rm /tmp/maxent.zip

ARG PIPELINES_VERSION=2.19.0-SNAPSHOT
LABEL be.vbp.pipelines.version=${PIPELINES_VERSION}
RUN curl -f https://build.natuurdata.dev.inbo.be/spatial-service/pipelines-${PIPELINES_VERSION}-shaded.jar -o /opt/vbp/pipelines/pipelines.jar

COPY pipelines/vocabularies/* /opt/vbp/pipelines/vocabularies/

ARG SOURCE
ARG COMMIT
ARG APP_VERSION
LABEL org.opencontainers.image.source=${SOURCE}
LABEL org.opencontainers.image.revision=${COMMIT}
LABEL org.opencontainers.image.version=${APP_VERSION}

COPY --from=builder /project/build/libs/spatial-service-${APP_VERSION}.war /spatial-service.war
COPY link-libs.sh /opt/vbp/spatial-service/link-libs.sh

HEALTHCHECK CMD curl --fail --silent http://localhost:8080/spatial-service/actuator/health || exit 1

# Libraries require linking from <data.dir>/modelling/... because the path is required to be a subfolder of the data directory
ENTRYPOINT ["sh", "-c", "/opt/vbp/spatial-service/link-libs.sh && java ${JAVA_OPTS} -jar /spatial-service.war"]

RUN groupadd --gid 1000 app && useradd --no-create-home --gid 1000 --uid 1000 app
RUN mkdir /data
RUN chown 1000:1000 /data
VOLUME /data

RUN mkdir /catalina
RUN chown 1000:1000 /catalina
VOLUME /catalina
ENV CATALINA_BASE=/catalina

USER 1000:1000
