//! Core simulation and risk-scoring engine for SolGuard.
//!
//! SG-M001.1 intentionally contains only a health/version placeholder.
//! Transaction simulation, analysis, and scoring are deferred to later
//! milestones.

/// Service identifier returned by the engine health placeholder.
pub const SERVICE_NAME: &str = "solguard-engine";

/// Engine crate version, sourced from `Cargo.toml`.
pub const ENGINE_VERSION: &str = env!("CARGO_PKG_VERSION");

/// Static health payload for the scaffolded engine.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EngineHealth {
    pub service: &'static str,
    pub version: &'static str,
    pub status: &'static str,
}

/// Returns the placeholder health and version information.
///
/// This is a static scaffold readiness check only; it does not report
/// simulation or risk-scoring capabilities.
#[must_use]
pub fn health() -> EngineHealth {
    EngineHealth {
        service: SERVICE_NAME,
        version: ENGINE_VERSION,
        status: "ok",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_reports_scaffold_identity() {
        let health = health();

        assert_eq!(health.service, "solguard-engine");
        assert_eq!(health.version, env!("CARGO_PKG_VERSION"));
        assert_eq!(health.status, "ok");
    }
}
