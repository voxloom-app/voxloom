//! Source/package contracts; actual bundled bytes are also checked before handoff.
use std::path::Path;

#[test]
fn permission_localizations_have_explicit_resource_destinations() {
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    let resources = &config["bundle"]["resources"];
    assert_eq!(
        resources
            .as_object()
            .unwrap()
            .keys()
            .filter(|source| source.ends_with(".lproj/InfoPlist.strings"))
            .count(),
        21
    );
    for locale in [
        "en", "fr", "es", "de", "it", "pt-BR", "ja", "ko", "zh-Hans", "zh-Hant", "pl", "nl", "uk",
        "ru", "id", "hi", "bn", "pa-Guru", "ar", "ur", "pa-Arab",
    ] {
        let source = format!("locales/{locale}.lproj/InfoPlist.strings");
        let target = format!("{locale}.lproj/InfoPlist.strings");
        assert_eq!(resources[&source], target, "bundle resource: {locale}");
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(source);
        let text = std::fs::read_to_string(path).expect("real localized permission file");
        let usage = text
            .lines()
            .find_map(|line| {
                line.strip_prefix("\"NSMicrophoneUsageDescription\" = \"")?
                    .strip_suffix("\";")
            })
            .expect("microphone permission string");
        assert!(!usage.trim().is_empty(), "nonempty usage: {locale}");
        assert_eq!(
            text.lines()
                .filter(|line| line.trim_start().starts_with('"'))
                .count(),
            1
        );
        assert!(!text.contains("NSAccessibilityUsageDescription"));
    }
}

#[test]
fn bundle_declares_supported_localizations_and_keeps_english_fallback() {
    let plist = include_str!("../Info.plist");
    let localizations = plist
        .split("<key>CFBundleLocalizations</key>")
        .nth(1)
        .unwrap()
        .split("</array>")
        .next()
        .unwrap();
    let declared = localizations
        .lines()
        .filter_map(|line| {
            line.trim()
                .strip_prefix("<string>")?
                .strip_suffix("</string>")
        })
        .collect::<Vec<_>>();
    assert_eq!(
        declared,
        [
            "en", "fr", "es", "de", "it", "pt-BR", "ja", "ko", "zh-Hans", "zh-Hant", "pl", "nl",
            "uk", "ru", "id", "hi", "bn", "pa-Guru", "ar", "ur", "pa-Arab"
        ]
    );
    // `lines()` accepts both LF and the CRLF a Windows checkout produces.
    let development_region = plist
        .split("<key>CFBundleDevelopmentRegion</key>")
        .nth(1)
        .and_then(|rest| rest.lines().map(str::trim).find(|line| !line.is_empty()));
    assert_eq!(development_region, Some("<string>en</string>"));
    assert!(plist.contains(
        "Voxloom captures audio locally for transcription. No audio leaves your device."
    ));
}
