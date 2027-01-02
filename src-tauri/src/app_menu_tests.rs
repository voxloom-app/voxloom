use super::*;
use std::collections::{BTreeMap, BTreeSet};

#[test]
fn every_update_menu_label_matches_its_settings_catalog() {
    assert_eq!(check_label(MenuLocale::En), "Check for updates");
    for name in [
        "fr", "es", "de", "it", "pt-BR", "ja", "ko", "zh-Hans", "zh-Hant", "pl", "nl", "uk", "ru",
        "id", "hi", "bn", "pa-Guru", "ar", "ur", "pa-Arab",
    ] {
        let locale = serde_json::from_value::<MenuLocale>(serde_json::json!(name)).unwrap();
        let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join(format!("../src/i18n/locales/{name}.ts"));
        let catalog = std::fs::read_to_string(path).unwrap();
        assert!(
            catalog.contains(&format!("'Check for updates': '{}'", check_label(locale))),
            "{name}"
        );
    }
}

#[test]
fn resolved_menu_locales_are_fixed_and_reject_label_or_command_injection() {
    for value in [
        "en", "fr", "es", "de", "it", "pt-BR", "ja", "ko", "zh-Hans", "zh-Hant", "pl", "nl", "uk",
        "ru", "id", "hi", "bn", "pa-Guru",
    ] {
        assert!(serde_json::from_value::<MenuLocale>(serde_json::json!(value)).is_ok());
    }
    for value in [
        serde_json::json!("system"),
        serde_json::json!("ID"),
        serde_json::json!("id-ID"),
        serde_json::json!("hi-Deva-IN"),
        serde_json::json!("bn-BD-u-nu-beng"),
        serde_json::json!("pa"),
        serde_json::json!("pa-IN"),
        serde_json::json!("pa-PK"),
        serde_json::json!("pa-Guru-PK"),
        serde_json::json!("pa-Arab-IN"),
        serde_json::json!("PA-guru"),
        serde_json::json!("pa-Guru-u-nu-guru"),
        serde_json::json!({ "id": null }),
        serde_json::json!({ "hi": null }),
        serde_json::json!({ "bn": null }),
        serde_json::json!({ "pa-Guru": null }),
        serde_json::json!(["pa-Guru"]),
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
fn batch5_menu_labels_preserve_paths_and_english_restoration() {
    let english = localized_labels(MenuLocale::En).collect::<BTreeMap<_, _>>();
    for (wire, settings, edit, close, quit) in [
        (
            "id",
            "Pengaturan…",
            "Edit",
            "Tutup Jendela",
            "Keluar dari Voxloom",
        ),
        ("hi", "सेटिंग्स…", "संपादन", "विंडो बंद करें", "Voxloom बंद करें"),
        ("bn", "সেটিংস…", "সম্পাদনা", "উইন্ডো বন্ধ করুন", "Voxloom বন্ধ করুন"),
        ("pa-Guru", "ਸੈਟਿੰਗਾਂ…", "ਸੋਧ", "ਵਿੰਡੋ ਬੰਦ ਕਰੋ", "Voxloom ਬੰਦ ਕਰੋ"),
    ] {
        let locale = serde_json::from_value::<MenuLocale>(serde_json::json!(wire))
            .expect("new exact locale must pass the native boundary");
        let labels = localized_labels(locale).collect::<Vec<_>>();
        let translated = labels.iter().copied().collect::<BTreeMap<_, _>>();
        assert_eq!(translated.len(), 22, "{wire}");
        assert_eq!(labels.len(), translated.len(), "no duplicate paths: {wire}");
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
fn batch5_author_menu_suggestions_keep_native_terminology() {
    let id = localized_labels(serde_json::from_value(serde_json::json!("id")).unwrap())
        .map(|(_, text)| text)
        .collect::<Vec<_>>();
    assert_eq!(
        id,
        [
            "Mengenai Voxloom",
            "Pengaturan…",
            "Layanan",
            "Sembunyikan Voxloom",
            "Sembunyikan Lainnya",
            "Keluar dari Voxloom",
            "Berkas",
            "Tutup Jendela",
            "Edit",
            "Urungkan",
            "Ulangi",
            "Potong",
            "Salin",
            "Tempel",
            "Pilih Semua",
            "Tampilan",
            "Alihkan Layar Penuh",
            "Jendela",
            "Minimalkan",
            "Perbesar/Perkecil",
            "Tutup Jendela",
            "Bantuan",
        ]
    );
    let hi = localized_labels(serde_json::from_value(serde_json::json!("hi")).unwrap())
        .map(|(_, text)| text)
        .collect::<Vec<_>>();
    assert_eq!(
        hi,
        [
            "Voxloom के बारे में",
            "सेटिंग्स…",
            "सेवाएँ",
            "Voxloom छिपाएँ",
            "अन्य ऐप छिपाएँ",
            "Voxloom बंद करें",
            "फ़ाइल",
            "विंडो बंद करें",
            "संपादन",
            "पूर्ववत करें",
            "दोहराएँ",
            "काटें",
            "कॉपी करें",
            "चिपकाएँ",
            "सभी चुनें",
            "दृश्य",
            "पूरी स्क्रीन चालू/बंद करें",
            "विंडो",
            "छोटा करें",
            "ज़ूम",
            "विंडो बंद करें",
            "मदद",
        ]
    );
    let pa = localized_labels(serde_json::from_value(serde_json::json!("pa-Guru")).unwrap())
        .map(|(_, text)| text)
        .collect::<Vec<_>>();
    assert_eq!(
        pa,
        [
            "Voxloom ਬਾਰੇ",
            "ਸੈਟਿੰਗਾਂ…",
            "ਸੇਵਾਵਾਂ",
            "Voxloom ਲੁਕਾਓ",
            "ਹੋਰ ਐਪਾਂ ਲੁਕਾਓ",
            "Voxloom ਬੰਦ ਕਰੋ",
            "ਫ਼ਾਈਲ",
            "ਵਿੰਡੋ ਬੰਦ ਕਰੋ",
            "ਸੋਧ",
            "ਪਿਛਲਾ ਬਦਲਾਅ ਵਾਪਸ ਲਓ",
            "ਬਦਲਾਅ ਮੁੜ ਕਰੋ",
            "ਕੱਟੋ",
            "ਨਕਲ ਕਰੋ",
            "ਚਿਪਕਾਓ",
            "ਸਭ ਚੁਣੋ",
            "ਵੇਖੋ",
            "ਪੂਰੀ ਸਕ੍ਰੀਨ ਚਾਲੂ ਜਾਂ ਬੰਦ ਕਰੋ",
            "ਵਿੰਡੋ",
            "ਛੋਟਾ ਕਰੋ",
            "ਆਕਾਰ ਬਦਲੋ",
            "ਵਿੰਡੋ ਬੰਦ ਕਰੋ",
            "ਮਦਦ",
        ]
    );
}

#[test]
fn batch5_bengali_author_menu_suggestions_keep_native_terminology() {
    let bn = localized_labels(serde_json::from_value(serde_json::json!("bn")).unwrap())
        .map(|(_, text)| text)
        .collect::<Vec<_>>();
    assert_eq!(
        bn,
        [
            "Voxloom সম্পর্কে",
            "সেটিংস…",
            "পরিষেবা",
            "Voxloom লুকান",
            "অন্যগুলো লুকান",
            "Voxloom বন্ধ করুন",
            "ফাইল",
            "উইন্ডো বন্ধ করুন",
            "সম্পাদনা",
            "পূর্বাবস্থায় ফেরান",
            "আবার করুন",
            "কেটে নিন",
            "কপি করুন",
            "পেস্ট করুন",
            "সব বেছে নিন",
            "দেখুন",
            "পূর্ণ পর্দা চালু/বন্ধ করুন",
            "উইন্ডো",
            "ছোট করে রাখুন",
            "জুম করুন",
            "উইন্ডো বন্ধ করুন",
            "সাহায্য",
        ]
    );
}

#[test]
fn rtl_menu_locales_accept_exact_strings_only_and_preserve_paths() {
    let english = localized_labels(MenuLocale::En).collect::<BTreeMap<_, _>>();
    for (wire, settings) in [
        ("ar", "الإعدادات…"),
        ("ur", "ترتیبات…"),
        ("pa-Arab", "ترتیباں…"),
    ] {
        let locale = serde_json::from_value::<MenuLocale>(serde_json::json!(wire))
            .expect("exact RTL locale accepted");
        let labels = localized_labels(locale).collect::<BTreeMap<_, _>>();
        assert_eq!(
            labels.keys().collect::<Vec<_>>(),
            english.keys().collect::<Vec<_>>()
        );
        assert_eq!(labels[&[0, 2][..]], settings);
        assert_eq!(labels.len(), 22);
        for label in labels.values() {
            assert!(!label.is_empty());
            assert!(!label.chars().any(char::is_control));
        }
        for invalid in [
            serde_json::json!(wire.to_uppercase()),
            serde_json::json!(format!("{wire}-PK")),
            serde_json::json!({wire: null}),
            serde_json::json!([wire]),
        ] {
            assert!(serde_json::from_value::<MenuLocale>(invalid).is_err());
        }
    }
    assert_eq!(
        localized_labels(MenuLocale::En).collect::<BTreeMap<_, _>>(),
        english
    );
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
