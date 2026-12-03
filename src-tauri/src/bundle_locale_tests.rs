//! Source/package contracts; actual bundled bytes are also checked before handoff.
use std::path::Path;

#[test]
fn permission_localizations_have_explicit_resource_destinations() {
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
    let resources = &config["bundle"]["resources"];
    for locale in ["en", "fr", "es", "de", "it", "pt-BR"] {
        let source = format!("locales/{locale}.lproj/InfoPlist.strings");
        let target = format!("{locale}.lproj/InfoPlist.strings");
        assert_eq!(resources[&source], target, "bundle resource: {locale}");
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join(source);
        let text = std::fs::read_to_string(path).expect("real localized permission file");
        assert!(text.contains("\"NSMicrophoneUsageDescription\" = \""));
        assert!(!text.contains("NSAccessibilityUsageDescription"));
    }
}

#[test]
fn bundle_declares_supported_localizations_and_keeps_english_fallback() {
    let plist = include_str!("../Info.plist");
    assert!(plist.contains("<key>CFBundleLocalizations</key>"));
    for locale in ["en", "fr", "es", "de", "it", "pt-BR"] {
        assert!(plist.contains(&format!("<string>{locale}</string>")));
    }
    assert!(plist.contains(
        "Voxloom captures audio locally for transcription. No audio leaves your device."
    ));
}
