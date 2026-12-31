FROM golang:1.25.5-alpine AS build
WORKDIR /src
COPY apps/api/go.mod apps/api/go.sum ./
RUN go mod download && go mod verify
COPY apps/api/ ./
RUN CGO_ENABLED=0 go build -mod=readonly -tags timetzdata -trimpath -o /out/ ./cmd/server ./cmd/worker

FROM alpine:3.22
RUN apk add --no-cache openssl ca-certificates
COPY --from=build /out/ /app/
COPY infrastructure/verified.sh infrastructure/verified.env infrastructure/interactive.sh infrastructure/demo.env /app/
USER 65532:65532
EXPOSE 8080
CMD ["sh","/app/interactive.sh"]
