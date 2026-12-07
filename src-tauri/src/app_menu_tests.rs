use super::*;
use std::collections::{BTreeMap, BTreeSet};

#[test]
fn resolved_menu_locales_are_fixed_and_reject_label_or_command_injection() {
    for value in [
        "en", "fr", "es", "de", "it", "pt-BR", "ja", "ko", "zh-Hans", "zh-Hant", "pl", "nl", "uk",
        "ru",
    ] {
        assert!(serde_json::from_value::<MenuLocale>(serde_json::json!(value)).is_ok());
    }
    for value in [
        serde_json::json!("system"),
        serde_json::json!("sv"),
        serde_json::json!("pl-PL"),
        serde_json::json!("NL"),
        serde_json::json!("uk-Cyrl"),
        serde_json::json!("ru-RU-u-nu-latn"),
        serde_json::json!("pl_Latn"),
        serde_json::json!("pl-u-nu-latn"),
        serde_json::json!("nl-Latn-BE"),
        serde_json::json!("uk-Cyrl-UA"),
        serde_json::json!("ru-Cyrl"),
        serde_json::json!("pl\u{0}"),
        serde_json::json!({ "pl": null }),
        serde_json::json!({ "nl": null }),
        serde_json::json!({ "uk": null }),
        serde_json::json!({ "ru": null }),
        serde_json::json!(["ru"]),
        serde_json::json!("fr-CA"),
        serde_json::json!("FR"),
        serde_json::json!("de-DE"),
        serde_json::json!("it-CH"),
        serde_json::json!("pt"),
        serde_json::json!("pt-PT"),
        serde_json::json!("PT-br"),
        serde_json::json!("ja-JP"),
        serde_json::json!("ko-KR"),
        serde_json::json!("zh"),
        serde_json::json!("zh-TW"),
        serde_json::json!("zh-Hans-CN"),
        serde_json::json!("zh-Hant-HK"),
        serde_json::json!("ZH-hant"),
        serde_json::json!("zh-Latn"),
        serde_json::json!("zh-Hant-u-nu-latn"),
        serde_json::json!("<b>Quit</b>"),
        serde_json::json!("quit"),
        serde_json::json!("en\u{0}fr"),
        serde_json::json!({ "locale": "fr", "quit": true }),
        serde_json::json!({ "en": null }),
        serde_json::json!({ "fr": null }),
        serde_json::json!({ "es": null }),
        serde_json::json!({ "de": null }),
        serde_json::json!({ "it": null }),
        serde_json::json!({ "pt-BR": null }),
        serde_json::json!({ "ja": null }),
        serde_json::json!({ "ko": null }),
        serde_json::json!({ "zh-Hans": null }),
        serde_json::json!({ "zh-Hant": null }),
        serde_json::json!(["zh-Hant"]),
        serde_json::json!(["pt-BR"]),
        serde_json::json!(["fr"]),
        serde_json::json!(null),
        serde_json::json!(17),
        serde_json::json!(true),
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
fn expanded_menu_locales_keep_the_same_paths_and_restore_english() {
    let english = localized_labels(MenuLocale::En).collect::<BTreeMap<_, _>>();
    for (wire, settings, edit, close, quit) in [
        (
            "de",
            "Einstellungen…",
            "Bearbeiten",
            "Fenster schließen",
            "Voxloom beenden",
        ),
        (
            "it",
            "Impostazioni…",
            "Modifica",
            "Chiudi finestra",
            "Esci da Voxloom",
        ),
        (
            "pt-BR",
            "Configurações…",
            "Editar",
            "Fechar Janela",
            "Encerrar Voxloom",
        ),
        ("ja", "設定…", "編集", "ウインドウを閉じる", "Voxloomを終了"),
        ("ko", "설정…", "편집", "윈도우 닫기", "Voxloom 종료"),
        ("zh-Hans", "设置…", "编辑", "关闭窗口", "退出Voxloom"),
        ("zh-Hant", "設定…", "編輯", "關閉視窗", "結束Voxloom"),
        (
            "pl",
            "Ustawienia…",
            "Edycja",
            "Zamknij okno",
            "Zakończ Voxloom",
        ),
        (
            "nl",
            "Instellingen…",
            "Bewerken",
            "Sluit venster",
            "Stop Voxloom",
        ),
        (
            "uk",
            "Налаштування…",
            "Редагування",
            "Закрити вікно",
            "Вийти з Voxloom",
        ),
        (
            "ru",
            "Настройки…",
            "Правка",
            "Закрыть окно",
            "Завершить Voxloom",
        ),
    ] {
        let locale = serde_json::from_value::<MenuLocale>(serde_json::json!(wire)).unwrap();
        let labels = localized_labels(locale).collect::<Vec<_>>();
        let translated = labels.iter().copied().collect::<BTreeMap<_, _>>();
        assert_eq!(translated.len(), english.len());
        assert_eq!(translated.len(), labels.len(), "no duplicate paths: {wire}");
        assert_eq!(
            translated.keys().collect::<Vec<_>>(),
            english.keys().collect::<Vec<_>>()
        );
        assert_eq!(translated[&[0, 2][..]], settings);
        assert_eq!(translated[&[2][..]], edit);
        assert_eq!(translated[&[1, 0][..]], close);
        assert_eq!(translated[&[4, 3][..]], close);
        assert_eq!(translated[&[0, 9][..]], quit);
        for (_, text) in labels {
            assert!(!text.is_empty());
            assert!(!text.chars().any(char::is_control));
            assert!(!text.contains(['<', '>', '&']));
        }
        assert_eq!(
            localized_labels(MenuLocale::En).collect::<BTreeMap<_, _>>(),
            english
        );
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
