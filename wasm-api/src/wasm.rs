//! Thin wasm_bindgen layer: JSON-compatible values in/out (plain objects, never `Map`),
//! domain errors thrown as `{code, field?, message, details?}` objects. No logic lives here.

use serde::de::DeserializeOwned;
use serde::Serialize;
use wasm_bindgen::prelude::*;

use crate::address::{self, Address};
use crate::cart::{self, Line, QtyMode};
use crate::checkout::{self, Checkout, Event};
use crate::error::DomainError;
use crate::money::{self, Money};
use crate::order::{self, OrderPayment};

type JsResult = Result<JsValue, JsValue>;

fn to_js<T: Serialize + ?Sized>(v: &T) -> JsResult {
    v.serialize(&serde_wasm_bindgen::Serializer::json_compatible())
        .map_err(|e| JsValue::from_str(&e.to_string()))
}

fn from_js<T: DeserializeOwned>(v: JsValue) -> Result<T, JsValue> {
    serde_wasm_bindgen::from_value(v)
        .map_err(|e| err(&DomainError::new("invalid_input", e.to_string())))
}

fn err(e: &DomainError) -> JsValue {
    to_js(e).unwrap_or_else(|x| x)
}

fn ok<T: Serialize>(r: Result<T, DomainError>) -> JsResult {
    r.map_err(|e| err(&e)).and_then(|v| to_js(&v))
}

#[wasm_bindgen(js_name = coreVersion)]
pub fn core_version() -> String {
    env!("CARGO_PKG_VERSION").to_owned()
}

// ---------------------------------------------------------------- money

#[wasm_bindgen(js_name = formatMoney)]
pub fn format_money(m: JsValue) -> Result<String, JsValue> {
    from_js::<Money>(m)?.format().map_err(|e| err(&e))
}

#[wasm_bindgen(js_name = moneyToDecimal)]
pub fn money_to_decimal(m: JsValue) -> Result<String, JsValue> {
    from_js::<Money>(m)?.to_decimal().map_err(|e| err(&e))
}

#[wasm_bindgen(js_name = parseMoney)]
pub fn parse_money(s: &str, currency: &str) -> JsResult {
    ok(Money::parse(s, currency))
}

#[wasm_bindgen(js_name = addMoney)]
pub fn add_money(a: JsValue, b: JsValue) -> JsResult {
    ok(from_js::<Money>(a)?.checked_add(&from_js(b)?))
}

#[wasm_bindgen(js_name = subtractMoney)]
pub fn subtract_money(a: JsValue, b: JsValue) -> JsResult {
    ok(from_js::<Money>(a)?.checked_sub(&from_js(b)?))
}

#[wasm_bindgen(js_name = multiplyMoney)]
pub fn multiply_money(m: JsValue, qty: i32) -> JsResult {
    ok(from_js::<Money>(m)?.checked_mul(i64::from(qty)))
}

#[wasm_bindgen(js_name = currencyExponent)]
pub fn currency_exponent(code: &str) -> Result<u32, JsValue> {
    money::exponent(code).map_err(|e| err(&e))
}

// ---------------------------------------------------------------- cart

/// Returns the integer quantity or throws `{code, field: "quantity", message}`.
/// `available`: sellable stock, `null`/`undefined` = unlimited. `mode`: "add" | "update".
#[wasm_bindgen(js_name = validateQuantity)]
pub fn validate_quantity(
    qty: f64,
    available: Option<f64>,
    in_cart: f64,
    mode: JsValue,
) -> Result<i32, JsValue> {
    let mode: QtyMode = from_js(mode)?;
    // stock counts come from JSON integers; saturate rather than trust floats
    let available = available.map(|a| a as i64);
    cart::validate_quantity(qty, available, in_cart as i64, mode)
        .map(|q| q as i32)
        .map_err(|e| err(&e))
}

#[wasm_bindgen(js_name = summarizeLines)]
pub fn summarize_lines(lines: JsValue, currency: &str) -> JsResult {
    ok(cart::summarize(&from_js::<Vec<Line>>(lines)?, currency))
}

// ---------------------------------------------------------------- address

/// Returns the normalized address or throws `{code: "invalid_address", details: [{field, code, message}]}`.
#[wasm_bindgen(js_name = validateAddress)]
pub fn validate_address(a: JsValue) -> JsResult {
    ok(
        address::validate_address(&from_js::<Address>(a)?).map_err(|errs| {
            DomainError::new("invalid_address", errs[0].message.clone()).with_details(errs)
        }),
    )
}

#[wasm_bindgen(js_name = validateEmail)]
pub fn validate_email(email: &str) -> Result<String, JsValue> {
    address::validate_email(email).map_err(|e| err(&e))
}

#[wasm_bindgen]
pub fn countries() -> JsResult {
    to_js(&address::countries())
}

#[wasm_bindgen]
pub fn regions(country: &str) -> JsResult {
    to_js(address::regions(country))
}

#[wasm_bindgen(js_name = postalCodeRequired)]
pub fn postal_code_required(country: &str) -> bool {
    address::postal_code_required(country)
}

// ---------------------------------------------------------------- checkout

#[wasm_bindgen(js_name = checkoutInit)]
pub fn checkout_init() -> JsResult {
    to_js(&Checkout::default())
}

/// `(state, event) → next state`, or throws `{code: "invalid_transition" | …}`.
#[wasm_bindgen(js_name = checkoutApply)]
pub fn checkout_apply(state: JsValue, event: JsValue) -> JsResult {
    let s: Checkout = from_js(state)?;
    let e: Event = from_js(event)?;
    ok(checkout::apply(&s, e))
}

#[wasm_bindgen(js_name = checkoutReachable)]
pub fn checkout_reachable(state: JsValue) -> JsResult {
    to_js(&checkout::reachable(&from_js(state)?))
}

// ---------------------------------------------------------------- order

/// Amount still to collect on a placed order (`Money`), or `null` when it cannot take payment.
/// Accepts the storefront `Order` as is (needs `status`, `financial_status`, `total`, `paid`).
#[wasm_bindgen(js_name = orderAmountDue)]
pub fn order_amount_due(o: JsValue) -> JsResult {
    ok(order::amount_due(&from_js::<OrderPayment>(o)?))
}

/// Why staff cannot take each action on an order, `null` when they can. Same code as the server
/// (`commercerack-rules`), which still has the last word.
#[derive(Serialize)]
struct OrderActions {
    cancel: Option<&'static str>,
    fulfill: Option<&'static str>,
}

#[wasm_bindgen(js_name = orderActions)]
pub fn order_actions(status: &str, fulfillment_status: &str) -> JsResult {
    use commercerack_rules::order::{check_cancel, check_fulfill};
    to_js(&OrderActions {
        cancel: check_cancel(status, fulfillment_status).err(),
        fulfill: check_fulfill(status, fulfillment_status).err(),
    })
}

// ---------------------------------------------------------------- products (staff)

/// The variant grid after an option edit: `[{options, row}]`, `row` = index of the old row it continues or
/// `null`. Throws `{message}` for options the server would refuse, and for more variants than it takes.
#[wasm_bindgen(js_name = regridVariants)]
pub fn regrid_variants(before: JsValue, rows: JsValue, after: JsValue) -> JsResult {
    use commercerack_rules::variants::{check_axes, regrid, Axis, MAX_VARIANTS};
    let bad = |m: String| err(&DomainError::new("invalid_options", m));
    let after: Vec<Axis> = from_js(after)?;
    check_axes(&after).map_err(bad)?;
    // before building them: three long lists multiply into millions
    let size = after
        .iter()
        .fold(1usize, |n, a| n.saturating_mul(a.values.len()));
    if size > MAX_VARIANTS {
        return Err(bad(format!(
            "these options make {size} variants; at most {MAX_VARIANTS}"
        )));
    }
    to_js(&regrid(
        &from_js::<Vec<Axis>>(before)?,
        &from_js::<Vec<Vec<String>>>(rows)?,
        &after,
    ))
}

/// Why the server would refuse this grid (`[{options, sku}]`), or `null`.
#[wasm_bindgen(js_name = checkVariants)]
pub fn check_variants(options: JsValue, rows: JsValue) -> Result<Option<String>, JsValue> {
    use commercerack_rules::variants::{validate, Axis, Row};
    Ok(validate(&from_js::<Vec<Axis>>(options)?, &from_js::<Vec<Row>>(rows)?).err())
}

/// The price after `{type: "percent", basis_points} | {type: "amount" | "set", minor}`.
#[wasm_bindgen(js_name = changePrice)]
pub fn change_price(price_minor: f64, change: JsValue) -> JsResult {
    #[allow(clippy::cast_possible_truncation)] // prices are far below 2^53
    let price = price_minor as i64;
    ok(commercerack_rules::price::change(price, from_js(change)?)
        .map_err(|m| DomainError::new("invalid_price", m)))
}

/// Every way to deliver a basket, with tax and total, as checkout charges it. Takes the basket
/// (`{subtotal_minor, weight_g, country, province}`) and the shop's zones, rates and tax rates.
#[wasm_bindgen(js_name = estimateDelivery)]
pub fn estimate_delivery(
    basket: JsValue,
    zones: JsValue,
    rates: JsValue,
    taxes: JsValue,
) -> JsResult {
    use commercerack_rules::quote::{estimate, Rate, TaxRate, Zone};
    ok(estimate(
        &from_js(basket)?,
        &from_js::<Vec<Zone<String>>>(zones)?,
        &from_js::<Vec<Rate<String>>>(rates)?,
        &from_js::<Vec<TaxRate>>(taxes)?,
    )
    .map_err(|m| DomainError::new("invalid_basket", m)))
}

// ---------------------------------------------------------------- CSV files (staff)

/// A CSV file as the server will read it: `{rows, units, errors: [{line, column, message}], ignored}`,
/// `units` = rows or products an import would apply. Throws `{message}` when the file cannot be used.
#[derive(Serialize)]
struct Sheet {
    rows: usize,
    units: usize,
    errors: Vec<commercerack_rules::sheet::RowError>,
    ignored: Vec<String>,
}

#[wasm_bindgen(js_name = checkSheet)]
pub fn check_sheet(dataset: &str, csv: &str, currency: &str) -> JsResult {
    use commercerack_rules::sheet::{check, Dataset};
    let bad = |m: String| DomainError::new("invalid_file", m);
    ok((|| {
        let dataset = Dataset::parse(dataset).ok_or_else(|| bad(format!("no {dataset} files")))?;
        let c = check(dataset, csv, money::exponent(currency)?).map_err(bad)?;
        Ok(Sheet {
            rows: c.rows,
            units: c.units.len(),
            errors: c.errors,
            ignored: c.ignored,
        })
    })())
}

/// Rows of text cells as a CSV file that no spreadsheet runs as formulas.
#[wasm_bindgen(js_name = writeSheet)]
pub fn write_sheet(rows: JsValue) -> Result<String, JsValue> {
    use commercerack_rules::sheet::{line, text};
    Ok(from_js::<Vec<Vec<String>>>(rows)?
        .iter()
        .map(|r| line(&r.iter().map(|c| text(c)).collect::<Vec<_>>()))
        .collect())
}
