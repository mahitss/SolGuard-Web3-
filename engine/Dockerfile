# syntax=docker/dockerfile:1

FROM rust:1-slim AS builder
WORKDIR /build

COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release --locked

FROM debian:bookworm-slim AS runtime
RUN groupadd --system --gid 10001 solguard \
    && useradd --system --uid 10001 --gid solguard --no-create-home --shell /usr/sbin/nologin solguard

COPY --from=builder /build/target/release/solguard-engine /usr/local/bin/solguard-engine

USER 10001:10001
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/solguard-engine"]
CMD ["--serve", "0.0.0.0:8080"]
