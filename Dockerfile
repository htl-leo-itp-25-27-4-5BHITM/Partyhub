FROM eclipse-temurin:21-jre-alpine

WORKDIR /app
COPY target/quarkus-app/ ./
COPY deployment/gallery/spring-party-photo.jpg deployment/gallery/spring-party-photo.jpg
EXPOSE 8080

CMD ["java", "-Dquarkus.profile=prod", "-jar", "quarkus-run.jar"]
