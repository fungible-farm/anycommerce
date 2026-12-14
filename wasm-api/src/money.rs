//! Money = i64 minor units + ISO 4217 code (same JSON shape as the backend). Never f64.
//! Formatting is deterministic and Intl-free: exponent from `iso_currency` (JPY 0, USD 2, KWD 3),
//! `-` sign, symbol, `,` thousands grouping, `.` decimal point — e.g. `-$1,234.50`, `¥1,500`.

use iso_currency::Currency;
use serde::{Deserialize, Serialize};

use crate::error::{DomainError, Result};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Money {
    pub amount_minor: i64,
    pub currency: String,
}

pub fn currency(code: &str) -> Result<Currency> {
    Currency::from_code(&code.trim().to_ascii_uppercase())
        .ok_or_else(|| DomainError::new("invalid_currency", format!("unknown currency {code}")))
}

/// Minor-unit exponent (USD → 2, JPY → 0, KWD → 3). Currencies without one (XAU) → 0.
pub fn exponent(code: &str) -> Result<u32> {
    Ok(u32::from(currency(code)?.exponent().unwrap_or(0)))
}

/// Display symbol. Dollar currencies other than USD get a disambiguating prefix (A$, CA$, …);
/// currencies without a distinct non-letter symbol use `CODE ` (e.g. `CHF 5.00`, `KWD 1.234`).
pub fn symbol(code: &str) -> Result<String> {
    let c = currency(code)?;
    let code = c.code();
    let s = match code {
        "AUD" => "A$".into(),
        "CAD" => "CA$".into(),
        "NZD" => "NZ$".into(),
        "HKD" => "HK$".into(),
        "SGD" => "S$".into(),
        "MXN" => "MX$".into(),
        "USD" => "$".into(),
        "CHF" => "CHF ".into(),
        _ => {
            let s = c.symbol().symbol;
            // letters (e.g. "Fr", "د.ك") read as words, not symbols
            if s == "$" || s.is_empty() || s.chars().any(char::is_alphabetic) {
                format!("{code} ")
            } else {
                s
            }
        }
    };
    Ok(s)
}

impl Money {
    pub fn new(amount_minor: i64, currency: impl Into<String>) -> Self {
        Self {
            amount_minor,
            currency: currency.into(),
        }
    }

    fn same(&self, o: &Money) -> Result<()> {
        if self.currency == o.currency {
            Ok(())
        } else {
            Err(DomainError::new(
                "currency_mismatch",
                format!("cannot combine {} and {}", self.currency, o.currency),
            ))
        }
    }

    pub fn checked_add(&self, o: &Money) -> Result<Money> {
        self.same(o)?;
        self.amount_minor
            .checked_add(o.amount_minor)
            .map(|a| Money::new(a, self.currency.clone()))
            .ok_or_else(overflow)
    }

    pub fn checked_sub(&self, o: &Money) -> Result<Money> {
        self.same(o)?;
        self.amount_minor
            .checked_sub(o.amount_minor)
            .map(|a| Money::new(a, self.currency.clone()))
            .ok_or_else(overflow)
    }

    pub fn checked_mul(&self, qty: i64) -> Result<Money> {
        self.amount_minor
            .checked_mul(qty)
            .map(|a| Money::new(a, self.currency.clone()))
            .ok_or_else(overflow)
    }

    /// Exact decimal string: `1999 USD` → `"19.99"`, `1500 JPY` → `"1500"`, `-5 USD` → `"-0.05"`.
    pub fn to_decimal(&self) -> Result<String> {
        let exp = exponent(&self.currency)? as usize;
        let (whole, frac) = split(self.amount_minor.unsigned_abs(), exp);
        let sign = if self.amount_minor < 0 { "-" } else { "" };
        Ok(if exp == 0 {
            format!("{sign}{whole}")
        } else {
            format!("{sign}{whole}.{frac}")
        })
    }

    /// `"$1,234.50"`, `"-€0.05"`, `"¥1,500"`, `"KWD 1.234"`.
    pub fn format(&self) -> Result<String> {
        let exp = exponent(&self.currency)? as usize;
        let sym = symbol(&self.currency)?;
        let (whole, frac) = split(self.amount_minor.unsigned_abs(), exp);
        let sign = if self.amount_minor < 0 { "-" } else { "" };
        let whole = group(&whole);
        Ok(if exp == 0 {
            format!("{sign}{sym}{whole}")
        } else {
            format!("{sign}{sym}{whole}.{frac}")
        })
    }

    /// Parse a plain decimal (`"19.99"`, `"-0.5"`, `"1500"`) into minor units; rejects excess precision.
    pub fn parse(s: &str, code: &str) -> Result<Money> {
        let exp = exponent(code)? as usize;
        let cur = currency(code)?.code().to_owned();
        let bad = || DomainError::new("invalid_amount", format!("not an amount: {s:?}"));
        let t = s.trim();
        let (neg, t) = match t.strip_prefix('-') {
            Some(r) => (true, r),
            None => (false, t),
        };
        let (w, f) = t.split_once('.').unwrap_or((t, ""));
        if w.is_empty()
            || !w.bytes().all(|b| b.is_ascii_digit())
            || !f.bytes().all(|b| b.is_ascii_digit())
        {
            return Err(bad());
        }
        if f.len() > exp {
            return Err(DomainError::new(
                "invalid_amount",
                format!("{cur} allows {exp} decimal places"),
            ));
        }
        let digits = format!("{w}{f:0<exp$}");
        let n: i64 = digits.parse().map_err(|_| overflow())?;
        Ok(Money::new(if neg { -n } else { n }, cur))
    }
}

/// Sum in one currency; empty → zero.
pub fn sum<'a>(items: impl IntoIterator<Item = &'a Money>, code: &str) -> Result<Money> {
    items
        .into_iter()
        .try_fold(Money::new(0, code), |acc, m| acc.checked_add(m))
}

fn overflow() -> DomainError {
    DomainError::new("overflow", "amount out of range")
}

fn split(abs: u64, exp: usize) -> (String, String) {
    let digits = format!("{abs:0>width$}", width = exp + 1);
    let (w, f) = digits.split_at(digits.len() - exp);
    (w.to_owned(), f.to_owned())
}

fn group(whole: &str) -> String {
    let mut out = String::with_capacity(whole.len() + whole.len() / 3);
    for (i, ch) in whole.chars().enumerate() {
        if i > 0 && (whole.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(ch);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn m(a: i64, c: &str) -> Money {
        Money::new(a, c)
    }

    #[test]
    fn exponents_from_iso() {
        assert_eq!(exponent("USD").unwrap(), 2);
        assert_eq!(exponent("JPY").unwrap(), 0);
        assert_eq!(exponent("KWD").unwrap(), 3);
        assert_eq!(exponent("XXZ").unwrap_err().code, "invalid_currency");
    }

    #[test]
    fn decimal_strings() {
        assert_eq!(m(1999, "USD").to_decimal().unwrap(), "19.99");
        assert_eq!(m(5, "USD").to_decimal().unwrap(), "0.05");
        assert_eq!(m(-1050, "USD").to_decimal().unwrap(), "-10.50");
        assert_eq!(m(1500, "JPY").to_decimal().unwrap(), "1500");
        assert_eq!(m(1234, "KWD").to_decimal().unwrap(), "1.234");
        assert_eq!(
            m(i64::MIN, "USD").to_decimal().unwrap(),
            "-92233720368547758.08"
        );
    }

    #[test]
    fn formatting() {
        assert_eq!(m(4998, "USD").format().unwrap(), "$49.98");
        assert_eq!(m(0, "USD").format().unwrap(), "$0.00");
        assert_eq!(m(123456789, "USD").format().unwrap(), "$1,234,567.89");
        assert_eq!(m(-5, "EUR").format().unwrap(), "-€0.05");
        assert_eq!(m(150000, "JPY").format().unwrap(), "¥150,000");
        assert_eq!(m(1999, "GBP").format().unwrap(), "£19.99");
        assert_eq!(m(1999, "AUD").format().unwrap(), "A$19.99");
        assert_eq!(m(1234, "KWD").format().unwrap(), "KWD 1.234");
        assert_eq!(m(500, "CHF").format().unwrap(), "CHF 5.00");
    }

    #[test]
    fn arithmetic() {
        assert_eq!(m(1999, "USD").checked_mul(3).unwrap(), m(5997, "USD"));
        assert_eq!(m(1, "USD").checked_add(&m(2, "USD")).unwrap(), m(3, "USD"));
        assert_eq!(m(1, "USD").checked_sub(&m(2, "USD")).unwrap(), m(-1, "USD"));
        assert_eq!(
            m(1, "USD").checked_add(&m(1, "EUR")).unwrap_err().code,
            "currency_mismatch"
        );
        assert_eq!(
            m(i64::MAX, "USD").checked_mul(2).unwrap_err().code,
            "overflow"
        );
        assert_eq!(
            sum([&m(1, "USD"), &m(2, "USD")], "USD").unwrap(),
            m(3, "USD")
        );
        assert_eq!(sum([], "USD").unwrap(), m(0, "USD"));
    }

    #[test]
    fn parsing() {
        assert_eq!(Money::parse("19.99", "USD").unwrap(), m(1999, "USD"));
        assert_eq!(Money::parse("19.9", "USD").unwrap(), m(1990, "USD"));
        assert_eq!(Money::parse(" -0.05 ", "usd").unwrap(), m(-5, "USD"));
        assert_eq!(Money::parse("1500", "JPY").unwrap(), m(1500, "JPY"));
        for bad in ["", "1.999", "abc", "1,000", ".5", "1e3", "--1"] {
            assert!(Money::parse(bad, "USD").is_err(), "{bad}");
        }
        assert!(Money::parse("1.5", "JPY").is_err());
    }

    #[test]
    fn json_shape_matches_backend() {
        let j = serde_json::to_value(m(500, "AUD")).unwrap();
        assert_eq!(
            j,
            serde_json::json!({"amount_minor": 500, "currency": "AUD"})
        );
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod props {
    use super::*;
    use proptest::prelude::*;

    const CODES: [&str; 5] = ["USD", "JPY", "KWD", "EUR", "GBP"];

    proptest! {
        #[test]
        fn decimal_roundtrips(a in any::<i64>().prop_filter("not MIN", |a| *a != i64::MIN), c in prop::sample::select(&CODES[..])) {
            let x = Money::new(a, c);
            prop_assert_eq!(Money::parse(&x.to_decimal().unwrap(), c).unwrap(), x);
        }

        #[test]
        fn format_strips_to_decimal(a in any::<i64>(), c in prop::sample::select(&CODES[..])) {
            let x = Money::new(a, c);
            let sym = symbol(c).unwrap();
            let f = x.format().unwrap().replacen(&sym, "", 1).replace(',', "");
            prop_assert_eq!(f, x.to_decimal().unwrap());
        }

        #[test]
        fn add_sub_inverse(a in -(1i64<<60)..(1i64<<60), b in -(1i64<<60)..(1i64<<60)) {
            let (x, y) = (Money::new(a, "USD"), Money::new(b, "USD"));
            prop_assert_eq!(x.checked_add(&y).unwrap().checked_sub(&y).unwrap(), x);
        }

        #[test]
        fn mul_is_repeated_add(a in -(1i64<<40)..(1i64<<40), q in 0i64..50) {
            let x = Money::new(a, "USD");
            let by_add = sum(std::iter::repeat_n(&x, q as usize), "USD").unwrap();
            prop_assert_eq!(x.checked_mul(q).unwrap(), by_add);
        }
    }
}
