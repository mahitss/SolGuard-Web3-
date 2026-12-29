# syntax=docker/dockerfile:1

FROM golang:1.27 AS builder
WORKDIR /src

COPY go.mod ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/gateway .

FROM alpine:3.21 AS runtime
RUN addgroup -S -g 10001 solguard \
    && adduser -S -D -H -u 10001 -G solguard -s /sbin/nologin solguard

COPY --from=builder /out/gateway /usr/local/bin/gateway

USER 10001:10001
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/gateway"]
