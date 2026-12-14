//! Placed-order payment state, mirroring the backend's `order::amount_due`: an order still takes payment
//! while it is `open` and its financial status is `pending` or `partially_paid` (e.g. a gift card covered
//! part of it) with something left to collect. `authorized` (manual capture) is not payable: the money is
//! held and the backend refuses a new intent until the merchant captures (review round 3 R3-4). Drives the storefront's "awaiting payment"
//! banner and the order page's "Pay now".

use serde::{Deserialize, Serialize};

use crate::error::Result;
use crate::money::Money;

/// The fields of a storefront `Order` this needs (extra JSON fields are ignored).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OrderPayment {
    pub status: String,
    pub financial_status: String,
    pub total: Money,
    pub paid: Money,
}

/// Financial statuses that can still take a payment (`authorized` awaits capture instead).
pub const PAYABLE_STATUSES: [&str; 2] = ["pending", "partially_paid"];

/// Amount still to collect (`total - paid`), or `None` when the order cannot take payment
/// (cancelled / closed, authorized, paid, refunded, voided, unknown status, or nothing left due).
pub fn amount_due(o: &OrderPayment) -> Result<Option<Money>> {
    if o.status != "open" || !PAYABLE_STATUSES.contains(&o.financial_status.as_str()) {
        return Ok(None);
    }
    let due = o.total.checked_sub(&o.paid)?;
    Ok((due.amount_minor > 0).then_some(due))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order(status: &str, fin: &str, total: i64, paid: i64) -> OrderPayment {
        OrderPayment {
            status: status.into(),
            financial_status: fin.into(),
            total: Money::new(total, "USD"),
            paid: Money::new(paid, "USD"),
        }
    }

    #[test]
    fn pending_order_owes_its_total() {
        assert_eq!(
            amount_due(&order("open", "pending", 5000, 0)).unwrap(),
            Some(Money::new(5000, "USD"))
        );
    }

    #[test]
    fn gift_card_part_payment_leaves_the_rest_due() {
        // $20 gift card on a $50 order → backend marks it partially_paid
        assert_eq!(
            amount_due(&order("open", "partially_paid", 5000, 2000)).unwrap(),
            Some(Money::new(3000, "USD"))
        );
    }

    /// Review round 3 R3-4: a manual-capture order is `authorized`; the backend refuses a new intent
    /// (409 "order already paid or authorized") until the merchant captures, so nothing is due here.
    #[test]
    fn authorized_awaits_capture_not_payment() {
        assert_eq!(
            amount_due(&order("open", "authorized", 5000, 0)).unwrap(),
            None
        );
        assert_eq!(
            amount_due(&order("open", "authorized", 5000, 2000)).unwrap(),
            None
        );
    }

    #[test]
    fn settled_or_cancelled_orders_owe_nothing() {
        for fin in [
            "paid",
            "partially_refunded",
            "refunded",
            "voided",
            "mystery",
        ] {
            assert_eq!(
                amount_due(&order("open", fin, 5000, 0)).unwrap(),
                None,
                "{fin}"
            );
        }
        assert_eq!(
            amount_due(&order("cancelled", "pending", 5000, 0)).unwrap(),
            None
        );
        assert_eq!(
            amount_due(&order("closed", "partially_paid", 5000, 100)).unwrap(),
            None
        );
        // nothing left (e.g. status not yet updated) → nothing to pay
        assert_eq!(
            amount_due(&order("open", "partially_paid", 5000, 5000)).unwrap(),
            None
        );
        assert_eq!(amount_due(&order("open", "pending", 0, 0)).unwrap(), None);
    }

    #[test]
    fn mixed_currencies_are_an_error() {
        let mut o = order("open", "pending", 5000, 0);
        o.paid = Money::new(0, "EUR");
        assert_eq!(amount_due(&o).unwrap_err().code, "currency_mismatch");
    }

    #[test]
    fn deserializes_from_a_full_order_json() {
        let o: OrderPayment = serde_json::from_str(
            r#"{"id":"o1","number":1001,"status":"open","financial_status":"partially_paid",
                "total":{"amount_minor":5000,"currency":"USD"},"paid":{"amount_minor":2000,"currency":"USD"},
                "lines":[]}"#,
        )
        .unwrap();
        assert_eq!(amount_due(&o).unwrap(), Some(Money::new(3000, "USD")));
    }

    #[cfg(not(target_arch = "wasm32"))]
    mod props {
        use super::*;
        use proptest::prelude::*;

        const STATUSES: [&str; 7] = [
            "pending",
            "authorized",
            "partially_paid",
            "paid",
            "partially_refunded",
            "refunded",
            "voided",
        ];

        proptest! {
            #[test]
            fn due_is_exactly_the_unpaid_rest_of_an_open_payable_order(
                fin in prop::sample::select(&STATUSES[..]),
                open in any::<bool>(),
                total in 0i64..10_000_000,
                paid in 0i64..10_000_000,
            ) {
                let o = order(if open { "open" } else { "cancelled" }, fin, total, paid);
                let due = amount_due(&o).unwrap();
                let payable = open && PAYABLE_STATUSES.contains(&fin) && paid < total;
                prop_assert_eq!(due.is_some(), payable);
                if fin == "authorized" {
                    prop_assert!(due.is_none(), "authorized: awaiting capture, no Pay now");
                }
                if let Some(d) = due {
                    prop_assert!(d.amount_minor > 0);
                    prop_assert_eq!(d.amount_minor + paid, total);
                    prop_assert_eq!(d.currency, "USD");
                }
            }
        }
    }
}
