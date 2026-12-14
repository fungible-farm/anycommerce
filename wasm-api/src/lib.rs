//! Storefront domain core: pure Rust (money, cart, address, checkout, order payment) + a thin wasm_bindgen layer
//! (`wasm`, wasm32 only). Native: `cargo test` (unit + proptest). Wasm: `wasm-pack test --node`.

pub mod address;
pub mod cart;
pub mod checkout;
pub mod error;
pub mod money;
pub mod order;

pub use error::DomainError;
pub use money::Money;

#[cfg(target_arch = "wasm32")]
pub mod wasm;
