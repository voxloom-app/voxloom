use super::*;
use std::collections::{BTreeMap, BTreeSet};

#[test]
fn resolved_menu_locales_are_fixed_and_reject_label_or_command_injection() {
    for value in ["en", "fr", "es"] {
        assert!(serde_json::from_value::<MenuLocale>(serde_json::json!(value)).is_ok());
    }
    for value in [
        serde_json::json!("system"),
        serde_json::json!("fr-CA"),
        serde_json::json!("FR"),
        serde_json::json!("<b>Quit</b>"),
        serde_json::json!("quit"),
        serde_json::json!("en\u{0}fr"),
        serde_json::json!({ "locale": "fr", "quit": true }),
        serde_json::json!({ "en": null }),
        serde_json::json!({ "fr": null }),
        serde_json::json!({ "es": null }),
        serde_json::json!(["fr"]),
        serde_json::json!(null),
        serde_json::json!(17),
    ] {
        assert!(
            serde_json::from_value::<MenuLocale>(value.clone()).is_err(),
            "{value}"
        );
    }
}

#[test]
fn switching_all_labels_in_place_restores_english_without_changing_paths() {
    let mut labels = BTreeMap::new();
    let mut apply = |locale| {
        for (path, text) in localized_labels(locale) {
            labels.insert(path.to_vec(), text);
        }
        labels.clone()
    };
    let english = apply(MenuLocale::En);
    let french = apply(MenuLocale::Fr);
    let spanish = apply(MenuLocale::Es);
    let restored = apply(MenuLocale::En);
    assert_eq!(english, restored);
    assert_eq!(english.len(), 22);
    assert_eq!(
        english.keys().collect::<Vec<_>>(),
        french.keys().collect::<Vec<_>>()
    );
    assert_eq!(
        english.keys().collect::<Vec<_>>(),
        spanish.keys().collect::<Vec<_>>()
    );
    for (map, settings, edit, close, quit) in [
        (
            &english,
            "Settings…",
            "Edit",
            "Close Window",
            "Quit Voxloom",
        ),
        (
            &french,
            "Réglages…",
            "Édition",
            "Fermer la fenêtre",
            "Quitter Voxloom",
        ),
        (
            &spanish,
            "Ajustes…",
            "Edición",
            "Cerrar ventana",
            "Salir de Voxloom",
        ),
    ] {
        assert_eq!(map[&vec![0, 2]], settings);
        assert_eq!(map[&vec![2]], edit);
        assert_eq!(map[&vec![1, 0]], close);
        assert_eq!(map[&vec![4, 3]], close);
        assert_eq!(map[&vec![0, 9]], quit);
    }
    for locale in [MenuLocale::En, MenuLocale::Fr, MenuLocale::Es] {
        let labels = localized_labels(locale).collect::<Vec<_>>();
        assert_eq!(
            labels
                .iter()
                .map(|(path, _)| *path)
                .collect::<BTreeSet<_>>()
                .len(),
            labels.len()
        );
        for (_, text) in labels {
            assert!(!text.is_empty());
            assert!(!text.chars().any(char::is_control));
            assert!(!text.contains(['<', '>', '&']));
        }
    }
}

#[test]
fn unsupported_platform_result_is_explicit_not_applied() {
    assert_eq!(
        serde_json::to_value(MenuLocaleOutcome::Unsupported).unwrap(),
        "unsupported"
    );
    assert_eq!(
        serde_json::to_value(MenuLocaleOutcome::Applied).unwrap(),
        "applied"
    );
}
