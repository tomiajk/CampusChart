# Build with apps/api as the context. Only files under the allowlist enter it.
FROM golang:1.25.5-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download && go mod verify
COPY . .
# Include IANA data for Lagos calendar calculations in a minimal runtime.
RUN CGO_ENABLED=0 go build -mod=readonly -tags timetzdata -trimpath -o /out/ ./cmd/...

FROM alpine:3.22
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /out/ /app/
RUN printf '%s\n' '#!/bin/sh' 'set -eu' \
    'export PGHOST="${DB_HOST:?}" PGPASSWORD="${READER_PASSWORD:?}"' \
    'export DATABASE_URL="dbname=campuschart user=campuscharts_reader port=5432"' \
    'unset READER_PASSWORD' 'exec /app/server' > /app/reader && chmod 755 /app/reader
USER 65532:65532
EXPOSE 8080
CMD ["/app/server"]
