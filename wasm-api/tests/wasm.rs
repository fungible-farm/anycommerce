//! Boundary tests for the wasm_bindgen layer (`wasm-pack test --node`): JS values in, plain objects out.
#![cfg(target_arch = "wasm32")]

use anycommerce_wasm::wasm::*;
use js_sys::{Array, Object, Reflect};
use wasm_bindgen::{JsCast, JsValue};
use wasm_bindgen_test::wasm_bindgen_test;

fn json(s: &str) -> JsValue {
    js_sys::JSON::parse(s).unwrap()
}

fn get(v: &JsValue, k: &str) -> JsValue {
    Reflect::get(v, &k.into()).unwrap()
}

fn is_plain_object(v: &JsValue) -> bool {
    v.is_object()
        && !v.is_instance_of::<js_sys::Map>()
        && Object::get_prototype_of(v) == Object::get_prototype_of(&Object::new())
}

#[wasm_bindgen_test]
fn money_roundtrip_as_plain_objects() {
    assert_eq!(
        format_money(json(r#"{"amount_minor":123456,"currency":"USD"}"#)).unwrap(),
        "$1,234.56"
    );
    let sum = add_money(
        json(r#"{"amount_minor":1,"currency":"USD"}"#),
        json(r#"{"amount_minor":2,"currency":"USD"}"#),
    )
    .unwrap();
    assert!(
        is_plain_object(&sum),
        "Money must serialize as a plain object, not Map"
    );
    assert_eq!(get(&sum, "amount_minor").as_f64(), Some(3.0));
    assert_eq!(get(&sum, "currency").as_string().as_deref(), Some("USD"));
    let m = multiply_money(json(r#"{"amount_minor":2499,"currency":"USD"}"#), 2).unwrap();
    assert_eq!(get(&m, "amount_minor").as_f64(), Some(4998.0));
    assert_eq!(currency_exponent("JPY").unwrap(), 0);
}

#[wasm_bindgen_test]
fn errors_are_thrown_as_objects() {
    let e = add_money(
        json(r#"{"amount_minor":1,"currency":"USD"}"#),
        json(r#"{"amount_minor":1,"currency":"EUR"}"#),
    )
    .unwrap_err();
    assert_eq!(
        get(&e, "code").as_string().as_deref(),
        Some("currency_mismatch")
    );
    let e = validate_quantity(0.0, None, 0.0, "add".into()).unwrap_err();
    assert_eq!(get(&e, "field").as_string().as_deref(), Some("quantity"));
    assert_eq!(
        validate_quantity(2.0, Some(5.0), 0.0, "add".into()).unwrap(),
        2
    );
    let e = format_money(json(r#"{"amount_minor":"x"}"#)).unwrap_err();
    assert_eq!(
        get(&e, "code").as_string().as_deref(),
        Some("invalid_input")
    );
}

#[wasm_bindgen_test]
fn address_validation_details() {
    let e = validate_address(json(r#"{"country":"ZZ"}"#)).unwrap_err();
    assert_eq!(
        get(&e, "code").as_string().as_deref(),
        Some("invalid_address")
    );
    let details: Array = get(&e, "details").dyn_into().unwrap();
    assert!(details
        .iter()
        .any(|d| get(&d, "field").as_string().as_deref() == Some("country")));
    let ok = validate_address(json(
        r#"{"first_name":"A","last_name":"B","line1":"1 Main","city":"X","region":"ontario","postal_code":"k1a0b1","country":"ca"}"#,
    ))
    .unwrap();
    assert_eq!(get(&ok, "region").as_string().as_deref(), Some("ON"));
    assert_eq!(
        get(&ok, "postal_code").as_string().as_deref(),
        Some("K1A 0B1")
    );
    let cs: Array = countries().unwrap().dyn_into().unwrap();
    assert!(cs.length() > 240);
}

#[wasm_bindgen_test]
fn checkout_state_machine_over_js() {
    let s = checkout_init().unwrap();
    assert_eq!(get(&s, "step").as_string().as_deref(), Some("cart"));
    let s = checkout_apply(s, json(r#"{"type":"begin","item_count":1}"#)).unwrap();
    assert_eq!(get(&s, "step").as_string().as_deref(), Some("contact"));
    let e = checkout_apply(s.clone(), json(r#"{"type":"complete","payment":"paid"}"#)).unwrap_err();
    assert_eq!(
        get(&e, "code").as_string().as_deref(),
        Some("invalid_transition")
    );
    let reach: Array = checkout_reachable(s).unwrap().dyn_into().unwrap();
    assert_eq!(reach.length(), 2);
}

#[wasm_bindgen_test]
fn order_amount_due_is_money_or_null() {
    // a full storefront Order: extra fields are ignored
    let partly = json(
        r#"{"id":"o1","number":1001,"status":"open","financial_status":"partially_paid",
            "total":{"amount_minor":5000,"currency":"USD"},"paid":{"amount_minor":2000,"currency":"USD"},
            "lines":[]}"#,
    );
    let due = order_amount_due(partly).unwrap();
    assert!(is_plain_object(&due));
    assert_eq!(get(&due, "amount_minor").as_f64(), Some(3000.0));
    let paid = json(
        r#"{"status":"open","financial_status":"paid",
            "total":{"amount_minor":5000,"currency":"USD"},"paid":{"amount_minor":5000,"currency":"USD"}}"#,
    );
    assert!(order_amount_due(paid).unwrap().is_null());
    let e = order_amount_due(json(r#"{"status":"open"}"#)).unwrap_err();
    assert_eq!(
        get(&e, "code").as_string().as_deref(),
        Some("invalid_input")
    );
}

#[wasm_bindgen_test]
fn order_actions_say_why_not_or_null() {
    let a = order_actions("open", "unfulfilled").unwrap();
    assert!(is_plain_object(&a));
    assert!(get(&a, "cancel").is_null() && get(&a, "fulfill").is_null());
    let a = order_actions("open", "fulfilled").unwrap();
    assert_eq!(
        get(&a, "cancel").as_string().as_deref(),
        Some("fulfilled orders cannot be cancelled")
    );
    assert_eq!(
        get(&a, "fulfill").as_string().as_deref(),
        Some("already fulfilled")
    );
}

#[wasm_bindgen_test]
fn option_edits_keep_known_variants_and_refuse_what_the_server_refuses() {
    let axes = |s: &str| json(s);
    let grid = regrid_variants(
        axes(r#"[{"name":"Size","values":["S","M"]}]"#),
        json(r#"[["S"],["M"]]"#),
        axes(r#"[{"name":"Size","values":["S","M"]},{"name":"Color","values":["Red","Blue"]}]"#),
    )
    .unwrap();
    let grid = js_sys::Array::from(&grid);
    assert_eq!(grid.length(), 4);
    assert_eq!(get(&grid.get(0), "row").as_f64(), Some(0.0));
    assert!(get(&grid.get(1), "row").is_null());

    let e = regrid_variants(
        json("[]"),
        json("[]"),
        json(r#"[{"name":"","values":["S"]}]"#),
    );
    assert_eq!(
        get(&e.unwrap_err(), "message").as_string().as_deref(),
        Some("an option needs a name")
    );
    let ten = r#"["1","2","3","4","5","6","7","8","9","10"]"#;
    let big = |third: &str| {
        regrid_variants(
            json("[]"),
            json("[[]]"), // a product without options has one variant
            json(&format!(
                r#"[{{"name":"A","values":{ten}}},{{"name":"B","values":{ten}}},{{"name":"C","values":{third}}}]"#
            )),
        )
    };
    assert_eq!(js_sys::Array::from(&big(r#"["x"]"#).unwrap()).length(), 100);
    assert_eq!(
        get(&big(r#"["x","y"]"#).unwrap_err(), "message")
            .as_string()
            .as_deref(),
        Some("these options make 200 variants; at most 100")
    );
}

#[wasm_bindgen_test]
fn variants_and_prices_are_checked_by_the_server_rules() {
    let size = r#"[{"name":"Size","values":["S","M"]}]"#;
    let good = json(r#"[{"options":["S"],"sku":"a"},{"options":["M"],"sku":null}]"#);
    assert_eq!(check_variants(json(size), good).unwrap(), None);
    let twice = json(r#"[{"options":["S"],"sku":"a"},{"options":["M"],"sku":"a"}]"#);
    assert_eq!(
        check_variants(json(size), twice).unwrap().as_deref(),
        Some("duplicate sku a")
    );

    let off = json(r#"{"type":"percent","basis_points":-1500}"#);
    assert_eq!(change_price(2000.0, off).unwrap().as_f64(), Some(1700.0));
    let below = json(r#"{"type":"amount","minor":-2001}"#);
    assert_eq!(
        get(&change_price(2000.0, below).unwrap_err(), "message")
            .as_string()
            .as_deref(),
        Some("the price would be below zero")
    );
}

#[wasm_bindgen_test]
fn delivery_is_estimated_with_the_server_rules() {
    let zones = || json(r#"[{"id":"z","countries":["AU"],"provinces":[]}]"#);
    let rates = || {
        json(
            r#"[{"id":"r","zone_id":"z","name":"Post","kind":"flat","min_value":0,"max_value":null,"price_minor":1000,"free_over_minor":5000}]"#,
        )
    };
    let taxes = || {
        json(
            r#"[{"country":"AU","province":null,"rate_bps":1000,"name":"GST","shipping_taxable":true}]"#,
        )
    };
    let total = |basket: &str| {
        let ways = estimate_delivery(json(basket), zones(), rates(), taxes()).unwrap();
        get(&Array::from(&ways).get(0), "total_minor").as_f64()
    };
    let au = r#"{"subtotal_minor":4000,"weight_g":0,"country":"AU","province":""}"#;
    assert_eq!(total(au), Some(5500.0)); // 40 + 10 post + 5 tax
    assert_eq!(total(&au.replace("4000", "5000")), Some(5500.0)); // free post
    assert_eq!(total(&au.replace("AU", "NZ")), Some(4000.0)); // nothing ships there, no tax
}

#[wasm_bindgen_test]
fn files_are_checked_by_the_server_rules() {
    let file = "handle,price,x\ntea,1.50,\nmug,1.505,\n";
    let c = check_sheet("products", file, "USD").unwrap();
    assert_eq!(get(&c, "rows").as_f64(), Some(2.0));
    assert_eq!(get(&c, "units").as_f64(), Some(1.0));
    let e = Array::from(&get(&c, "errors")).get(0);
    assert_eq!(get(&e, "line").as_f64(), Some(3.0));
    assert_eq!(get(&e, "column").as_string().as_deref(), Some("price"));
    assert_eq!(Array::from(&get(&c, "ignored")).length(), 1);
    let refused = check_sheet("products", "title\n", "USD").unwrap_err();
    assert_eq!(
        get(&refused, "message").as_string().as_deref(),
        Some("the column handle is missing")
    );

    let csv = write_sheet(json(r#"[["Name","Net"],["=1+1, \"x\"","5.00"]]"#)).unwrap();
    assert_eq!(csv, "Name,Net\n\"'=1+1, \"\"x\"\"\",5.00\n");
}
