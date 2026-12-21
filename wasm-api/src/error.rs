//! One error shape for every domain check; serialized as `{code, field?, message}` across the wasm boundary.

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, thiserror::Error)]
#[error("{message}")]
pub struct DomainError {
    /// Stable machine code, e.g. `required`, `invalid_country`, `currency_mismatch`.
    pub code: &'static str,
    /// Form field the error belongs to, if any (e.g. `postal_code`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub field: Option<&'static str>,
    pub message: String,
    /// Per-field errors behind a summary error (e.g. every invalid address field).
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub details: Vec<DomainError>,
}

impl DomainError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            field: None,
            message: message.into(),
            details: Vec::new(),
        }
    }

    pub fn field(field: &'static str, code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            field: Some(field),
            message: message.into(),
            details: Vec::new(),
        }
    }

    #[must_use]
    pub fn with_details(mut self, details: Vec<DomainError>) -> Self {
        self.details = details;
        self
    }
}

pub type Result<T, E = DomainError> = std::result::Result<T, E>;
