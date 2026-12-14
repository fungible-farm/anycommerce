//! Checkout step state machine: `cart → contact → shipping → payment → done`.
//! Pure + immutable: `apply(state, event) -> Result<state>`; the Vue store holds the state and calls the
//! backend between events (PATCH cart, GET shipping_rates, POST checkout). Once an order is placed the
//! cart is completed server-side, so the flow can no longer go back.

use serde::{Deserialize, Serialize};

use crate::address::{validate_address, validate_email, Address};
use crate::error::{DomainError, Result};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Step {
    #[default]
    Cart,
    Contact,
    Shipping,
    Payment,
    Done,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentStatus {
    /// Order placed; no payment taken in the storefront (no processor configured, or deferred).
    Pending,
    Paid,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Checkout {
    pub step: Step,
    pub email: Option<String>,
    pub shipping_address: Option<Address>,
    /// `None` with `shipping_selected` = shop ships free (no rates configured; see `Event::SelectRate`).
    pub shipping_rate_id: Option<String>,
    pub shipping_selected: bool,
    pub order_id: Option<String>,
    pub payment: Option<PaymentStatus>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
#[allow(clippy::large_enum_variant)] // short-lived, one per click
pub enum Event {
    /// Cart → Contact. The cart must have at least one item.
    Begin { item_count: i64 },
    /// Contact → Shipping. Validates + normalizes email and address.
    SubmitContact {
        email: String,
        shipping_address: Address,
    },
    /// Shipping → Payment. `rate_id` must be one of `available` (the rates quoted for the cart's address).
    /// No quote means "we don't ship there", unless `ships_free` (the shop has no rates configured at all),
    /// where `rate_id` must be `None`.
    SelectRate {
        rate_id: Option<String>,
        available: Vec<String>,
        #[serde(default)]
        ships_free: bool,
    },
    /// Stay on Payment with the order recorded (cart is now completed; no going back).
    OrderPlaced { order_id: String },
    /// Payment → Done.
    Complete { payment: PaymentStatus },
    /// Jump back to an earlier step before the order is placed (keeps entered data).
    GoTo { step: Step },
    /// Cart changed while checking out: back to Cart, shipping choice dropped.
    CartChanged,
}

fn bad_step(state: &Checkout, ev: &str) -> DomainError {
    DomainError::new(
        "invalid_transition",
        format!("{ev} is not allowed at step {:?}", state.step),
    )
}

pub fn apply(state: &Checkout, event: Event) -> Result<Checkout> {
    use Step::*;
    let mut s = state.clone();
    let locked = s.order_id.is_some();
    match event {
        Event::Begin { item_count } => {
            if locked || s.step == Done {
                return Err(bad_step(state, "begin"));
            }
            if item_count <= 0 {
                return Err(DomainError::new("empty_cart", "Your cart is empty"));
            }
            s.step = Contact;
        }
        Event::SubmitContact {
            email,
            shipping_address,
        } => {
            if s.step != Contact {
                return Err(bad_step(state, "submit_contact"));
            }
            let email = validate_email(&email);
            let addr = validate_address(&shipping_address);
            let mut errs: Vec<DomainError> = email.as_ref().err().cloned().into_iter().collect();
            if let Err(e) = &addr {
                errs.extend(e.iter().cloned());
            }
            if let Some(first) = errs.first() {
                return Err(
                    DomainError::new("invalid_contact", first.message.clone()).with_details(errs)
                );
            }
            let addr = addr.expect("checked");
            if s.shipping_address.as_ref() != Some(&addr) {
                s.shipping_rate_id = None;
                s.shipping_selected = false;
            }
            s.email = email.ok();
            s.shipping_address = Some(addr);
            s.step = Shipping;
        }
        Event::SelectRate {
            rate_id,
            available,
            ships_free,
        } => {
            if s.step != Shipping {
                return Err(bad_step(state, "select_rate"));
            }
            match &rate_id {
                None if available.is_empty() && ships_free => {}
                None if available.is_empty() => {
                    return Err(DomainError::field(
                        "shipping_rate_id",
                        "no_shipping",
                        "We don't ship to this address",
                    ))
                }
                None => {
                    return Err(DomainError::field(
                        "shipping_rate_id",
                        "required",
                        "Choose a shipping method",
                    ))
                }
                Some(r) if available.contains(r) => {}
                Some(_) => {
                    return Err(DomainError::field(
                        "shipping_rate_id",
                        "invalid_rate",
                        "That shipping method is not available",
                    ))
                }
            }
            s.shipping_rate_id = rate_id;
            s.shipping_selected = true;
            s.step = Payment;
        }
        Event::OrderPlaced { order_id } => {
            if s.step != Payment || locked {
                return Err(bad_step(state, "order_placed"));
            }
            if order_id.trim().is_empty() {
                return Err(DomainError::new("invalid_order", "missing order id"));
            }
            s.order_id = Some(order_id);
        }
        Event::Complete { payment } => {
            if s.step != Payment || !locked {
                return Err(bad_step(state, "complete"));
            }
            s.payment = Some(payment);
            s.step = Done;
        }
        Event::GoTo { step } => {
            if locked || step > s.step || step == Done {
                return Err(bad_step(state, "go_to"));
            }
            s.step = step;
        }
        Event::CartChanged => {
            if locked {
                return Err(bad_step(state, "cart_changed"));
            }
            s.step = Cart;
            s.shipping_rate_id = None;
            s.shipping_selected = false;
        }
    }
    Ok(s)
}

/// Steps the UI may link back to (breadcrumb), given the state.
pub fn reachable(state: &Checkout) -> Vec<Step> {
    if state.order_id.is_some() {
        return vec![state.step];
    }
    [Step::Cart, Step::Contact, Step::Shipping, Step::Payment]
        .into_iter()
        .filter(|s| *s <= state.step)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use Step::*;

    pub(crate) fn addr() -> Address {
        Address {
            first_name: "Ada".into(),
            last_name: "Lovelace".into(),
            line1: "1 Main St".into(),
            city: "Springfield".into(),
            region: "IL".into(),
            postal_code: "62701".into(),
            country: "US".into(),
            ..Address::default()
        }
    }

    fn contact() -> Event {
        Event::SubmitContact {
            email: "ada@example.com".into(),
            shipping_address: addr(),
        }
    }

    fn run(evs: Vec<Event>) -> Result<Checkout> {
        evs.into_iter()
            .try_fold(Checkout::default(), |s, e| apply(&s, e))
    }

    #[test]
    fn happy_path() {
        let s = run(vec![
            Event::Begin { item_count: 2 },
            contact(),
            Event::SelectRate {
                rate_id: Some("r1".into()),
                available: vec!["r1".into()],
                ships_free: false,
            },
            Event::OrderPlaced {
                order_id: "o1".into(),
            },
            Event::Complete {
                payment: PaymentStatus::Pending,
            },
        ])
        .unwrap();
        assert_eq!(s.step, Done);
        assert_eq!(s.email.as_deref(), Some("ada@example.com"));
        assert_eq!(s.shipping_rate_id.as_deref(), Some("r1"));
        assert_eq!(s.payment, Some(PaymentStatus::Pending));
    }

    #[test]
    fn empty_cart_cannot_begin() {
        assert_eq!(
            run(vec![Event::Begin { item_count: 0 }]).unwrap_err().code,
            "empty_cart"
        );
    }

    #[test]
    fn contact_errors_carry_field_details() {
        let s = run(vec![Event::Begin { item_count: 1 }]).unwrap();
        let e = apply(
            &s,
            Event::SubmitContact {
                email: "nope".into(),
                shipping_address: Address::default(),
            },
        )
        .unwrap_err();
        assert_eq!(e.code, "invalid_contact");
        let fields: Vec<_> = e.details.iter().filter_map(|d| d.field).collect();
        assert!(
            fields.contains(&"email") && fields.contains(&"line1") && fields.contains(&"country")
        );
        assert_eq!(
            apply(&s, contact())
                .unwrap()
                .shipping_address
                .unwrap()
                .region,
            "IL"
        );
    }

    #[test]
    fn rate_selection_rules() {
        let s = run(vec![Event::Begin { item_count: 1 }, contact()]).unwrap();
        let pick = |r: Option<&str>, avail: &[&str]| {
            apply(
                &s,
                Event::SelectRate {
                    rate_id: r.map(Into::into),
                    available: avail.iter().map(|a| a.to_string()).collect(),
                    ships_free: false,
                },
            )
        };
        assert_eq!(pick(None, &["r1"]).unwrap_err().code, "required");
        assert_eq!(pick(Some("r2"), &["r1"]).unwrap_err().code, "invalid_rate");
        assert_eq!(pick(Some("r1"), &["r1"]).unwrap().step, Payment);
    }

    /// No quote for the address is not "free shipping" unless the shop ships free (has no rates at all):
    /// the backend rejects checkout with 422 "no shipping rates for this address".
    #[test]
    fn no_rates_for_the_address_blocks_unless_the_shop_ships_free() {
        let s = run(vec![Event::Begin { item_count: 1 }, contact()]).unwrap();
        let e = apply(
            &s,
            Event::SelectRate {
                rate_id: None,
                available: vec![],
                ships_free: false,
            },
        )
        .unwrap_err();
        assert_eq!((e.code, e.field), ("no_shipping", Some("shipping_rate_id")));
        assert_eq!(e.message, "We don't ship to this address");
        let free = apply(
            &s,
            Event::SelectRate {
                rate_id: None,
                available: vec![],
                ships_free: true,
            },
        )
        .unwrap();
        assert_eq!(
            (free.step, free.shipping_rate_id, free.shipping_selected),
            (Payment, None, true)
        );
        // a shop that ships free but quotes rates still needs a choice
        let e = apply(
            &s,
            Event::SelectRate {
                rate_id: None,
                available: vec!["r1".into()],
                ships_free: true,
            },
        );
        assert_eq!(e.unwrap_err().code, "required");
        // `ships_free` is optional in JSON (defaults to false)
        let ev: Event = serde_json::from_value(
            serde_json::json!({"type": "select_rate", "rate_id": null, "available": []}),
        )
        .unwrap();
        assert_eq!(apply(&s, ev).unwrap_err().code, "no_shipping");
    }

    #[test]
    fn out_of_order_events_rejected() {
        let s = Checkout::default();
        assert_eq!(apply(&s, contact()).unwrap_err().code, "invalid_transition");
        assert_eq!(
            apply(
                &s,
                Event::OrderPlaced {
                    order_id: "o".into()
                }
            )
            .unwrap_err()
            .code,
            "invalid_transition"
        );
        assert_eq!(
            apply(
                &s,
                Event::Complete {
                    payment: PaymentStatus::Paid
                }
            )
            .unwrap_err()
            .code,
            "invalid_transition"
        );
        assert_eq!(
            apply(&s, Event::GoTo { step: Payment }).unwrap_err().code,
            "invalid_transition"
        );
    }

    #[test]
    fn going_back_keeps_data_and_address_change_drops_rate() {
        let s = run(vec![
            Event::Begin { item_count: 1 },
            contact(),
            Event::SelectRate {
                rate_id: Some("r1".into()),
                available: vec!["r1".into()],
                ships_free: false,
            },
            Event::GoTo { step: Contact },
        ])
        .unwrap();
        assert_eq!(s.step, Contact);
        assert_eq!(s.shipping_rate_id.as_deref(), Some("r1"));
        assert_eq!(
            apply(&s, contact()).unwrap().shipping_rate_id.as_deref(),
            Some("r1")
        );
        let moved = Event::SubmitContact {
            email: "ada@example.com".into(),
            shipping_address: Address {
                city: "Chicago".into(),
                ..addr()
            },
        };
        let s2 = apply(&s, moved).unwrap();
        assert_eq!((s2.shipping_rate_id, s2.shipping_selected), (None, false));
        assert_eq!(apply(&s, Event::CartChanged).unwrap().step, Cart);
        assert_eq!(reachable(&s), vec![Cart, Contact]);
    }

    #[test]
    fn placed_order_locks_the_flow() {
        let s = run(vec![
            Event::Begin { item_count: 1 },
            contact(),
            Event::SelectRate {
                rate_id: None,
                available: vec![],
                ships_free: true,
            },
            Event::OrderPlaced {
                order_id: "o1".into(),
            },
        ])
        .unwrap();
        assert_eq!(
            apply(&s, Event::GoTo { step: Contact }).unwrap_err().code,
            "invalid_transition"
        );
        assert_eq!(
            apply(&s, Event::CartChanged).unwrap_err().code,
            "invalid_transition"
        );
        assert_eq!(
            apply(
                &s,
                Event::OrderPlaced {
                    order_id: "o2".into()
                }
            )
            .unwrap_err()
            .code,
            "invalid_transition"
        );
        assert_eq!(reachable(&s), vec![Payment]);
    }

    #[test]
    fn json_shapes() {
        let e: Event =
            serde_json::from_value(serde_json::json!({"type": "begin", "item_count": 1})).unwrap();
        assert_eq!(e, Event::Begin { item_count: 1 });
        let j = serde_json::to_value(Checkout::default()).unwrap();
        assert_eq!(j["step"], "cart");
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod props {
    use super::*;
    use proptest::prelude::*;

    fn event() -> impl Strategy<Value = Event> {
        let step = prop::sample::select(vec![
            Step::Cart,
            Step::Contact,
            Step::Shipping,
            Step::Payment,
            Step::Done,
        ]);
        prop_oneof![
            (-1i64..3).prop_map(|n| Event::Begin { item_count: n }),
            any::<bool>().prop_map(|ok| Event::SubmitContact {
                email: if ok { "a@b.co".into() } else { "x".into() },
                shipping_address: tests::addr(),
            }),
            (
                prop::option::of(prop::sample::select(vec!["r1", "r2"])),
                any::<bool>(),
                any::<bool>()
            )
                .prop_map(|(r, some, ships_free)| Event::SelectRate {
                    rate_id: r.map(Into::into),
                    available: if some { vec!["r1".into()] } else { vec![] },
                    ships_free,
                }),
            Just(Event::OrderPlaced {
                order_id: "o1".into()
            }),
            prop::sample::select(vec![PaymentStatus::Pending, PaymentStatus::Paid])
                .prop_map(|p| Event::Complete { payment: p }),
            step.prop_map(|s| Event::GoTo { step: s }),
            Just(Event::CartChanged),
        ]
    }

    proptest! {
        /// Whatever the shopper clicks, the invariants of each step hold; errors never mutate state.
        #[test]
        fn invariants_hold(evs in prop::collection::vec(event(), 0..30)) {
            let mut s = Checkout::default();
            for e in evs {
                let before = s.clone();
                // without a rate, only a shop that ships free may move on to payment
                let rateless_paid = matches!(&e, Event::SelectRate { rate_id: None, ships_free: false, .. });
                match apply(&s, e) {
                    Ok(n) => {
                        prop_assert!(!rateless_paid, "no rate + no free shipping must not reach payment");
                        if before.order_id.is_some() {
                            prop_assert!(n.step >= before.step, "no going back after order");
                            prop_assert_eq!(&n.order_id, &before.order_id);
                        }
                        s = n;
                    }
                    Err(_) => prop_assert_eq!(&s, &before),
                }
                if s.step >= Step::Shipping { prop_assert!(s.email.is_some() && s.shipping_address.is_some()); }
                if s.step >= Step::Payment { prop_assert!(s.shipping_selected); }
                if s.order_id.is_some() { prop_assert!(s.step >= Step::Payment); }
                prop_assert_eq!(s.step == Step::Done, s.payment.is_some());
            }
        }
    }
}
