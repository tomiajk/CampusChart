FROM golang:1.25.5-alpine AS build
WORKDIR /src
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download && go mod verify
COPY apps/api/ ./
RUN CGO_ENABLED=0 go build -mod=readonly -trimpath -o /migrate ./cmd/migrate

RUN CGO_ENABLED=0 go build -mod=readonly -trimpath -o /staff-bootstrap ./cmd/staff-bootstrap

FROM alpine:3.22
RUN apk add --no-cache postgresql17-client busybox-extras && mkdir /empty
COPY --from=build /migrate /staff-bootstrap /app/
COPY infrastructure/founder.sql infrastructure/campuses.sql infrastructure/accounts.sh infrastructure/demo*.sql infrastructure/public-reader.sql infrastructure/bootstrap.sh /app/
USER 65532:65532
CMD ["sh", "/app/bootstrap.sh"]
