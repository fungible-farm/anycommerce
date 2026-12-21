//! Cart line rules mirrored from the backend (`commercerack-cart`: quantity 1..=1000, 0 removes on update)
//! so the UI can reject bad input before a round trip. The server still reprices and is authoritative.

use serde::{Deserialize, Serialize};

use crate::error::{DomainError, Result};
use crate::money::{self, Money};

pub const MAX_QTY: i64 = 1000;

/// Whether the quantity is for a new line (`Add`: 1..=MAX) or an existing one (`Update`: 0 removes).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QtyMode {
    Add,
    Update,
}

/// Validate a quantity typed by the shopper. `available` = sellable stock (`None` = unlimited);
/// `in_cart` = units of this variant already in the cart (counted against stock when adding).
pub fn validate_quantity(
    qty: f64,
    available: Option<i64>,
    in_cart: i64,
    mode: QtyMode,
) -> Result<i64> {
    let f = "quantity";
    if !qty.is_finite() || qty.fract() != 0.0 {
        return Err(DomainError::field(
            f,
            "not_integer",
            "Quantity must be a whole number",
        ));
    }
    let min = if mode == QtyMode::Add { 1 } else { 0 };
    if qty < min as f64 {
        return Err(DomainError::field(
            f,
            "too_small",
            format!("Quantity must be at least {min}"),
        ));
    }
    if qty > MAX_QTY as f64 {
        return Err(DomainError::field(
            f,
            "too_large",
            format!("Quantity must be at most {MAX_QTY}"),
        ));
    }
    let q = qty as i64;
    let want = if mode == QtyMode::Add {
        q + in_cart.max(0)
    } else {
        q
    };
    match available {
        Some(a) if a <= 0 && q > 0 => Err(DomainError::field(f, "sold_out", "Sold out")),
        Some(a) if want > a => Err(DomainError::field(
            f,
            "insufficient_stock",
            format!("Only {a} available"),
        )),
        _ => Ok(q),
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Line {
    pub quantity: i64,
    pub unit_price: Money,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Summary {
    pub item_count: i64,
    pub subtotal: Money,
}

/// Item count + subtotal of lines in `currency` (optimistic UI; server totals win).
pub fn summarize(lines: &[Line], currency: &str) -> Result<Summary> {
    let mut subtotal = Money::new(0, money::currency(currency)?.code());
    let mut item_count = 0i64;
    for l in lines {
        if l.quantity < 0 {
            return Err(DomainError::field(
                "quantity",
                "too_small",
                "negative quantity",
            ));
        }
        subtotal = subtotal.checked_add(&l.unit_price.checked_mul(l.quantity)?)?;
        item_count = item_count
            .checked_add(l.quantity)
            .ok_or_else(|| DomainError::new("overflow", "too many items"))?;
    }
    Ok(Summary {
        item_count,
        subtotal,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use QtyMode::*;

    #[test]
    fn quantity_bounds() {
        assert_eq!(validate_quantity(1.0, None, 0, Add).unwrap(), 1);
        assert_eq!(validate_quantity(1000.0, None, 0, Add).unwrap(), 1000);
        assert_eq!(validate_quantity(0.0, None, 0, Update).unwrap(), 0);
        assert_eq!(
            validate_quantity(0.0, None, 0, Add).unwrap_err().code,
            "too_small"
        );
        assert_eq!(
            validate_quantity(-1.0, None, 0, Update).unwrap_err().code,
            "too_small"
        );
        assert_eq!(
            validate_quantity(1001.0, None, 0, Add).unwrap_err().code,
            "too_large"
        );
        assert_eq!(
            validate_quantity(1.5, None, 0, Add).unwrap_err().code,
            "not_integer"
        );
        assert_eq!(
            validate_quantity(f64::NAN, None, 0, Add).unwrap_err().code,
            "not_integer"
        );
        assert_eq!(validate_quantity(1.0, None, 0, Add).err(), None);
    }

    #[test]
    fn quantity_against_stock() {
        assert_eq!(
            validate_quantity(1.0, Some(0), 0, Add).unwrap_err().code,
            "sold_out"
        );
        assert_eq!(
            validate_quantity(3.0, Some(2), 0, Add).unwrap_err().code,
            "insufficient_stock"
        );
        assert_eq!(
            validate_quantity(2.0, Some(2), 1, Add).unwrap_err().code,
            "insufficient_stock"
        );
        assert_eq!(validate_quantity(2.0, Some(2), 0, Update).unwrap(), 2);
        assert_eq!(validate_quantity(0.0, Some(0), 0, Update).unwrap(), 0);
        assert_eq!(validate_quantity(1.0, Some(5), 4, Add).unwrap(), 1);
        assert_eq!(
            validate_quantity(3.0, Some(2), 0, Add).unwrap_err().field,
            Some("quantity")
        );
    }

    #[test]
    fn summary() {
        let l = |q, a| Line {
            quantity: q,
            unit_price: Money::new(a, "USD"),
        };
        let s = summarize(&[l(2, 2499), l(1, 750)], "USD").unwrap();
        assert_eq!(
            s,
            Summary {
                item_count: 3,
                subtotal: Money::new(5748, "USD")
            }
        );
        assert_eq!(
            summarize(&[], "usd").unwrap().subtotal,
            Money::new(0, "USD")
        );
        let eur = Line {
            quantity: 1,
            unit_price: Money::new(1, "EUR"),
        };
        assert_eq!(
            summarize(&[eur], "USD").unwrap_err().code,
            "currency_mismatch"
        );
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod props {
    use super::*;
    use proptest::prelude::*;

    proptest! {
        #[test]
        fn accepted_add_quantities_respect_bounds_and_stock(q in -5.0f64..1100.0, avail in prop::option::of(-1i64..1100), in_cart in 0i64..1100) {
            if let Ok(n) = validate_quantity(q, avail, in_cart, QtyMode::Add) {
                prop_assert!((1..=MAX_QTY).contains(&n));
                prop_assert_eq!(n as f64, q);
                if let Some(a) = avail { prop_assert!(n + in_cart <= a); }
            }
        }

        #[test]
        fn subtotal_is_sum_of_line_totals(lines in prop::collection::vec((0i64..1000, 0i64..1_000_000), 0..20)) {
            let ls: Vec<Line> = lines.iter().map(|&(q, a)| Line { quantity: q, unit_price: Money::new(a, "USD") }).collect();
            let s = summarize(&ls, "USD").unwrap();
            prop_assert_eq!(s.subtotal.amount_minor, lines.iter().map(|(q, a)| q * a).sum::<i64>());
            prop_assert_eq!(s.item_count, lines.iter().map(|(q, _)| q).sum::<i64>());
        }
    }
}
