//! Shipping address + contact email validation. Same JSON shape as the backend `Address`
//! (`line1`, `region`, `postal_code`, ISO 3166-1 alpha-2 `country`). Collects every field error for the form
//! and returns the normalized address (trimmed, country/region upper-cased, region names → ISO 3166-2 codes).

use serde::{Deserialize, Serialize};

use crate::error::DomainError;

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Address {
    pub first_name: String,
    pub last_name: String,
    pub company: String,
    pub line1: String,
    pub line2: String,
    pub city: String,
    pub region: String,
    pub postal_code: String,
    pub country: String,
    pub phone: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Named {
    pub code: &'static str,
    pub name: &'static str,
}

/// All ISO 3166-1 countries, sorted by name.
pub fn countries() -> Vec<Named> {
    let mut v: Vec<Named> = iso_country::data::all()
        .into_iter()
        .map(|c| Named {
            code: c.alpha2,
            name: c.name,
        })
        .collect();
    v.sort_by(|a, b| a.name.cmp(b.name));
    v
}

/// Trim + upper-case an alpha-2 code and check it exists (`" gb"` → `"GB"`).
pub fn normalize_country(code: &str) -> Option<String> {
    let c = code.trim().to_ascii_uppercase();
    (c.len() == 2 && c.parse::<iso_country::Country>().is_ok()).then_some(c)
}

/// ISO 3166-2 subdivisions for countries where a region is required; empty elsewhere.
pub fn regions(country: &str) -> &'static [Named] {
    match country.trim().to_ascii_uppercase().as_str() {
        "US" => US,
        "CA" => CA,
        "AU" => AU,
        _ => &[],
    }
}

/// Countries that do not use postal codes (form makes the field optional).
const NO_POSTCODE: &[&str] = &[
    "AE", "AG", "AO", "BS", "BZ", "FJ", "GH", "HK", "IE", "JM", "QA", "TV", "ZW",
];

pub fn postal_code_required(country: &str) -> bool {
    !NO_POSTCODE.contains(&country.trim().to_ascii_uppercase().as_str())
}

pub fn validate_email(email: &str) -> Result<String, DomainError> {
    let e = email.trim();
    let bad = || DomainError::field("email", "invalid_email", "Enter a valid email address");
    if e.is_empty() {
        return Err(DomainError::field("email", "required", "Email is required"));
    }
    let (local, domain) = e.rsplit_once('@').ok_or_else(bad)?;
    let ok = e.len() <= 254
        && !local.is_empty()
        && !local.contains('@')
        && !e.chars().any(char::is_whitespace)
        && domain.contains('.')
        && !domain.starts_with('.')
        && !domain.ends_with('.')
        && !domain.contains("..");
    if ok {
        Ok(e.to_owned())
    } else {
        Err(bad())
    }
}

pub fn validate_address(a: &Address) -> Result<Address, Vec<DomainError>> {
    let mut errs = Vec::new();
    let t = |s: &str| s.trim().to_owned();
    let mut out = Address {
        first_name: t(&a.first_name),
        last_name: t(&a.last_name),
        company: t(&a.company),
        line1: t(&a.line1),
        line2: t(&a.line2),
        city: t(&a.city),
        region: t(&a.region),
        postal_code: t(&a.postal_code),
        country: t(&a.country),
        phone: t(&a.phone),
    };
    let mut need = |v: &str, field: &'static str, label: &str, max: usize| {
        if v.is_empty() {
            errs.push(DomainError::field(
                field,
                "required",
                format!("{label} is required"),
            ));
        } else if v.chars().count() > max {
            errs.push(DomainError::field(
                field,
                "too_long",
                format!("{label} is too long (max {max})"),
            ));
        }
    };
    need(&out.first_name, "first_name", "First name", 128);
    need(&out.last_name, "last_name", "Last name", 128);
    need(&out.line1, "line1", "Address", 255);
    need(&out.city, "city", "City", 128);

    match normalize_country(&out.country) {
        Some(c) => out.country = c,
        None if out.country.is_empty() => errs.push(DomainError::field(
            "country",
            "required",
            "Country is required",
        )),
        None => errs.push(DomainError::field(
            "country",
            "invalid_country",
            format!("Unknown country {}", out.country),
        )),
    }

    let subs = regions(&out.country);
    if !subs.is_empty() {
        let r = out.region.as_str();
        match subs
            .iter()
            .find(|s| s.code.eq_ignore_ascii_case(r) || s.name.eq_ignore_ascii_case(r))
        {
            Some(s) => out.region = s.code.to_owned(),
            None if r.is_empty() => errs.push(DomainError::field(
                "region",
                "required",
                "State/province is required",
            )),
            None => errs.push(DomainError::field(
                "region",
                "invalid_region",
                format!("Unknown state/province {r}"),
            )),
        }
    }

    match postal(&out.country, &out.postal_code) {
        Ok(p) => out.postal_code = p,
        Err(e) => errs.push(e),
    }
    if out
        .phone
        .chars()
        .any(|c| !(c.is_ascii_digit() || " +-().".contains(c)))
    {
        errs.push(DomainError::field(
            "phone",
            "invalid_phone",
            "Phone may contain digits, spaces and + - ( ) only",
        ));
    }
    if errs.is_empty() {
        Ok(out)
    } else {
        Err(errs)
    }
}

fn postal(country: &str, p: &str) -> Result<String, DomainError> {
    let f = "postal_code";
    if p.is_empty() {
        return if postal_code_required(country) {
            Err(DomainError::field(f, "required", "Postal code is required"))
        } else {
            Ok(String::new())
        };
    }
    let bad = |fmt: &str| {
        DomainError::field(
            f,
            "invalid_postal_code",
            format!("Postal code must look like {fmt}"),
        )
    };
    let digits = |s: &str, n: usize| s.len() == n && s.bytes().all(|b| b.is_ascii_digit());
    match country {
        "US" => {
            let ok = match p.split_once('-') {
                Some((a, b)) => digits(a, 5) && digits(b, 4),
                None => digits(p, 5),
            };
            if ok {
                Ok(p.to_owned())
            } else {
                Err(bad("12345 or 12345-6789"))
            }
        }
        "AU" => {
            if digits(p, 4) {
                Ok(p.to_owned())
            } else {
                Err(bad("2000"))
            }
        }
        "CA" => {
            let c: String = p
                .chars()
                .filter(|c| !c.is_whitespace())
                .collect::<String>()
                .to_ascii_uppercase();
            let b = c.as_bytes();
            let ok = b.len() == 6
                && b.iter().enumerate().all(|(i, ch)| {
                    if i % 2 == 0 {
                        ch.is_ascii_alphabetic()
                    } else {
                        ch.is_ascii_digit()
                    }
                });
            if ok {
                Ok(format!("{} {}", &c[..3], &c[3..]))
            } else {
                Err(bad("K1A 0B1"))
            }
        }
        _ if p.chars().count() > 16 => {
            Err(DomainError::field(f, "too_long", "Postal code is too long"))
        }
        _ => Ok(p.to_ascii_uppercase()),
    }
}

macro_rules! named {
    ($($c:literal $n:literal),* $(,)?) => { &[$(Named { code: $c, name: $n }),*] };
}

static US: &[Named] = named![
    "AL" "Alabama", "AK" "Alaska", "AZ" "Arizona", "AR" "Arkansas", "CA" "California", "CO" "Colorado",
    "CT" "Connecticut", "DE" "Delaware", "DC" "District of Columbia", "FL" "Florida", "GA" "Georgia",
    "HI" "Hawaii", "ID" "Idaho", "IL" "Illinois", "IN" "Indiana", "IA" "Iowa", "KS" "Kansas",
    "KY" "Kentucky", "LA" "Louisiana", "ME" "Maine", "MD" "Maryland", "MA" "Massachusetts",
    "MI" "Michigan", "MN" "Minnesota", "MS" "Mississippi", "MO" "Missouri", "MT" "Montana",
    "NE" "Nebraska", "NV" "Nevada", "NH" "New Hampshire", "NJ" "New Jersey", "NM" "New Mexico",
    "NY" "New York", "NC" "North Carolina", "ND" "North Dakota", "OH" "Ohio", "OK" "Oklahoma",
    "OR" "Oregon", "PA" "Pennsylvania", "RI" "Rhode Island", "SC" "South Carolina", "SD" "South Dakota",
    "TN" "Tennessee", "TX" "Texas", "UT" "Utah", "VT" "Vermont", "VA" "Virginia", "WA" "Washington",
    "WV" "West Virginia", "WI" "Wisconsin", "WY" "Wyoming", "AS" "American Samoa", "GU" "Guam",
    "MP" "Northern Mariana Islands", "PR" "Puerto Rico", "UM" "U.S. Minor Outlying Islands",
    "VI" "U.S. Virgin Islands", "AA" "Armed Forces Americas", "AE" "Armed Forces Europe", "AP" "Armed Forces Pacific",
];

static CA: &[Named] = named![
    "AB" "Alberta", "BC" "British Columbia", "MB" "Manitoba", "NB" "New Brunswick",
    "NL" "Newfoundland and Labrador", "NS" "Nova Scotia", "NT" "Northwest Territories", "NU" "Nunavut",
    "ON" "Ontario", "PE" "Prince Edward Island", "QC" "Quebec", "SK" "Saskatchewan", "YT" "Yukon",
];

static AU: &[Named] = named![
    "ACT" "Australian Capital Territory", "NSW" "New South Wales", "NT" "Northern Territory",
    "QLD" "Queensland", "SA" "South Australia", "TAS" "Tasmania", "VIC" "Victoria", "WA" "Western Australia",
];

#[cfg(test)]
mod tests {
    use super::*;

    fn us() -> Address {
        Address {
            first_name: " Ada ".into(),
            last_name: "Lovelace".into(),
            line1: "1 Main St".into(),
            city: "Springfield".into(),
            region: "illinois".into(),
            postal_code: "62701".into(),
            country: "us".into(),
            ..Address::default()
        }
    }

    fn codes(e: Vec<DomainError>) -> Vec<(&'static str, &'static str)> {
        e.into_iter()
            .map(|e| (e.field.unwrap_or(""), e.code))
            .collect()
    }

    #[test]
    fn normalizes_valid_us_address() {
        let a = validate_address(&us()).unwrap();
        assert_eq!(
            (a.first_name.as_str(), a.country.as_str(), a.region.as_str()),
            ("Ada", "US", "IL")
        );
    }

    #[test]
    fn collects_all_errors() {
        let e = validate_address(&Address::default()).unwrap_err();
        assert_eq!(
            codes(e),
            [
                ("first_name", "required"),
                ("last_name", "required"),
                ("line1", "required"),
                ("city", "required"),
                ("country", "required"),
                ("postal_code", "required"),
            ]
        );
    }

    #[test]
    fn country_and_region() {
        let mut a = us();
        a.country = "ZZ".into();
        assert_eq!(
            codes(validate_address(&a).unwrap_err()),
            [("country", "invalid_country")]
        );
        let mut a = us();
        a.region = "XX".into();
        assert_eq!(
            codes(validate_address(&a).unwrap_err()),
            [("region", "invalid_region")]
        );
        a.region = String::new();
        assert_eq!(
            codes(validate_address(&a).unwrap_err()),
            [("region", "required")]
        );
        let gb = Address {
            country: "gb".into(),
            region: "Greater London".into(),
            postal_code: "sw1a 1aa".into(),
            ..us()
        };
        let gb = validate_address(&gb).unwrap();
        assert_eq!(
            (gb.region.as_str(), gb.postal_code.as_str()),
            ("Greater London", "SW1A 1AA")
        );
    }

    #[test]
    fn postal_codes() {
        let with = |country: &str, region: &str, p: &str| {
            validate_address(&Address {
                country: country.into(),
                region: region.into(),
                postal_code: p.into(),
                ..us()
            })
        };
        assert!(with("US", "CA", "94105-1234").is_ok());
        assert_eq!(
            codes(with("US", "CA", "9410").unwrap_err()),
            [("postal_code", "invalid_postal_code")]
        );
        assert_eq!(with("CA", "on", "k1a0b1").unwrap().postal_code, "K1A 0B1");
        assert!(with("CA", "ON", "123456").is_err());
        assert!(with("AU", "NSW", "2000").is_ok());
        assert!(with("AU", "NSW", "200").is_err());
        assert_eq!(with("HK", "", "").unwrap().postal_code, "");
        assert!(with("DE", "", "").is_err());
    }

    #[test]
    fn phone() {
        let a = Address {
            phone: "+1 (555) 010-0000".into(),
            ..us()
        };
        assert!(validate_address(&a).is_ok());
        let a = Address {
            phone: "call me".into(),
            ..us()
        };
        assert_eq!(
            codes(validate_address(&a).unwrap_err()),
            [("phone", "invalid_phone")]
        );
    }

    #[test]
    fn emails() {
        assert_eq!(validate_email(" a@b.co ").unwrap(), "a@b.co");
        for bad in [
            "", "a", "a@b", "@b.co", "a@.co", "a@b.co.", "a b@c.co", "a@b..co",
        ] {
            assert!(validate_email(bad).is_err(), "{bad}");
        }
        assert_eq!(validate_email("").unwrap_err().code, "required");
    }

    #[test]
    fn country_list() {
        let c = countries();
        assert!(c.len() > 240);
        assert!(c.iter().any(|n| n.code == "US"));
        assert!(c.windows(2).all(|w| w[0].name <= w[1].name));
        assert!(regions("ca").iter().any(|r| r.code == "QC"));
        assert!(regions("GB").is_empty());
    }

    #[test]
    fn json_shape_matches_backend() {
        let a: Address =
            serde_json::from_value(serde_json::json!({"line1": "x", "city": "y", "country": "US"}))
                .unwrap();
        assert_eq!(a.line1, "x");
        let j = serde_json::to_value(&a).unwrap();
        for k in [
            "first_name",
            "last_name",
            "company",
            "line1",
            "line2",
            "city",
            "region",
            "postal_code",
            "country",
            "phone",
        ] {
            assert!(j.get(k).is_some(), "{k}");
        }
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod props {
    use super::*;
    use proptest::prelude::*;

    proptest! {
        #[test]
        fn validation_is_idempotent(first in ".{0,5}", city in "[a-zA-Z ]{0,8}", country in "[a-zA-Z]{0,3}", region in "[a-zA-Z ]{0,6}", postal in "[0-9A-Za-z -]{0,8}") {
            let a = Address { first_name: first, last_name: "L".into(), line1: "1".into(), city, country, region, postal_code: postal, ..Address::default() };
            if let Ok(n) = validate_address(&a) {
                prop_assert_eq!(validate_address(&n).unwrap(), n.clone());
                prop_assert!(normalize_country(&n.country).is_some());
            }
        }

        #[test]
        fn email_never_panics(s in ".{0,40}") {
            let _ = validate_email(&s);
        }
    }
}
