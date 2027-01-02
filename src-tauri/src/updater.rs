//! Native only: webviews must not be able to download or install directly.
use tauri::{AppHandle, Runtime};
use tauri_plugin_updater::{Builder, RemoteRelease, RemoteReleaseInner};

// Shared with the offline verifier, including the final feed after editing.
pub const MAX_MANIFEST: usize = 256 * 1024;
pub const MAX_ARCHIVE: usize = 256 * 1024 * 1024;

pub(super) fn register<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<bool> {
    // Development, ad-hoc and ordinary releases omit the updater overlay.
    let Some(config) = app.config().plugins.0.get("updater") else {
        return Ok(false);
    };
    if config["pubkey"]
        .as_str()
        .is_none_or(|s| s.trim().is_empty())
        || config["requireSignedVersion"] != true
        || config["allowDowngrades"] != false
    {
        return Ok(false);
    }
    // Registration does not contact the feed. Signature and signed-version
    // checks are enforced by Tauri during both download and installation.
    app.plugin(
        Builder::new()
            .default_version_comparator(|current, release| {
                release.version.cmp_precedence(&current).is_gt() && stable_universal(&release)
            })
            .build(),
    )?;
    Ok(true)
}

// The feed is not signed. Only accept stable offers for one universal archive,
// without tying the client to the current package host.
fn stable_universal(release: &RemoteRelease) -> bool {
    let RemoteReleaseInner::Static { platforms } = &release.data else {
        return false;
    };
    let (Some(arm), Some(intel)) = (
        platforms.get("darwin-aarch64"),
        platforms.get("darwin-x86_64"),
    ) else {
        return false;
    };
    // Tauri prefers bundle-specific keys over the generic architecture.
    let overrides = platforms
        .keys()
        .any(|key| key.starts_with("darwin-aarch64-") || key.starts_with("darwin-x86_64-"));
    !overrides
        && release.version.pre.is_empty()
        && release.version.build.is_empty()
        && arm.url.scheme() == "https"
        && arm.url.username().is_empty()
        && arm.url.password().is_none()
        && !arm.signature.trim().is_empty()
        && arm.url == intel.url
        && arm.signature == intel.signature
}

// Tauri reports every comparator rejection as None. Distinguish a broken
// newer stable offer from an ineligible channel or an actual non-update.
pub(super) fn restore<R: Runtime>(
    app: &AppHandle<R>,
    manifest: serde_json::Value,
) -> Result<Option<tauri_plugin_updater::Update>, ()> {
    use tauri_plugin_updater::UpdaterExt;
    let release: RemoteRelease = serde_json::from_value(manifest.clone()).map_err(|_| ())?;
    if release
        .version
        .cmp_precedence(&app.package_info().version)
        .is_gt()
        && release.version.pre.is_empty()
        && release.version.build.is_empty()
        && !stable_universal(&release)
    {
        return Err(());
    }
    app.updater()
        .and_then(|u| u.restore_update(manifest))
        .map_err(|_| ())
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::{engine::general_purpose::STANDARD, Engine};
    use serde_json::{json, Value};
    use tauri::test::{mock_builder, mock_context, noop_assets};
    use tauri_plugin_updater::{Error, UpdaterExt};

    // Public test vector from tauri-plugin-updater 2.14.1, updater.rs::offline_tests.
    // Existing signature of the bytes "test" for version 2.0.0; never a release key.
    const PUBLIC_KEY: &str = "untrusted comment: minisign public key: A49EF4746FA6E6D7\nRWTX5qZvdPSepDGWg2bz8n6ArQnBMwgQK1geVosorcbLzcunD+KJ+cYe";
    const SIGNATURE: &str = concat!(
        "untrusted comment: signature from tauri secret key\n",
        "RUTX5qZvdPSepPF2zsjvP/L/TQtBLRnWRvaq+4omK1UEugtQp/USrGiI1v762sDy3id3aor7bRC9ETyeot6lMHHrWoZ5hjUM1Qc=\n",
        "trusted comment: timestamp:1791649051\tfile:payload\tversion:2.0.0\n",
        "DDq2CLOEl5cQmC2eJRHlnZPVViOZsu1CjpPKQoei4A/XBfkDqGO0B+QMrcrHgEQ5qV3mne75tdFWhJpqUXh9AA=="
    );

    fn offer(version: &str, url: &str) -> Value {
        let asset = json!({ "url": url, "signature": STANDARD.encode(SIGNATURE) });
        json!({ "version": version, "platforms": {
            "darwin-aarch64": asset, "darwin-x86_64": asset
        }})
    }

    #[test]
    fn missing_key_or_weakened_policy_keeps_the_plugin_disabled() {
        for config in [
            Value::Null,
            json!({"pubkey":"  ", "requireSignedVersion":true, "allowDowngrades":false}),
            json!({"pubkey":"test", "requireSignedVersion":false, "allowDowngrades":false}),
            json!({"pubkey":"test", "requireSignedVersion":true, "allowDowngrades":true}),
        ] {
            let mut context = mock_context(noop_assets());
            if !config.is_null() {
                context
                    .config_mut()
                    .plugins
                    .0
                    .insert("updater".into(), config);
            }
            let app = mock_builder().build(context).unwrap();
            assert!(!register(app.handle()).unwrap());
        }
    }

    #[test]
    fn offline_offer_policy_uses_the_release_plugin_without_installing() {
        let mut context = mock_context(noop_assets());
        context.package_info_mut().version = "1.0.0".parse().unwrap();
        let overlay: Value =
            serde_json::from_str(include_str!("../tauri.updater.conf.json")).unwrap();
        let mut config = overlay["plugins"]["updater"].clone();
        config["pubkey"] = json!(STANDARD.encode(PUBLIC_KEY));
        context
            .config_mut()
            .plugins
            .0
            .insert("updater".into(), config);
        let app = mock_builder().build(context).unwrap();
        assert!(register(app.handle()).unwrap());
        let updater = app.updater().unwrap();
        let url = "https://github.com/example/releases/download/v2.0.0/test.app.tar.gz";
        for version in ["0.9.0", "1.0.0", "1.1.0-beta.1", "1.1.0+test"] {
            assert!(updater
                .restore_update(offer(version, url))
                .unwrap()
                .is_none());
        }
        for source in [url, "https://downloads.example.org/v2.0.0/test.app.tar.gz"] {
            let update = updater
                .restore_update(offer("2.0.0", source))
                .unwrap()
                .unwrap();
            assert_eq!(update.download_url.as_str(), source);
            update.verify(b"test").unwrap();
            assert!(matches!(
                update.verify(b"tampered"),
                Err(Error::Minisign(_))
            ));
        }
        let relabeled = updater
            .restore_update(offer("3.0.0", url))
            .unwrap()
            .unwrap();
        assert!(matches!(
            relabeled.verify(b"test"),
            Err(Error::SignedVersionMismatch { .. })
        ));
        let mut split = offer("1.1.0", url);
        split["platforms"]["darwin-x86_64"]["signature"] = json!("different");
        let mut shadow = offer("1.1.0", url);
        shadow["platforms"]["darwin-aarch64-app"] = json!({"url": url, "signature": "other"});
        for bad in [
            split,
            shadow,
            offer("1.1.0", "http://example.org/test.app.tar.gz"),
        ] {
            assert!(restore(app.handle(), bad.clone()).is_err());
            assert!(updater.restore_update(bad).unwrap().is_none());
        }
        let mut missing = offer("1.1.0", url);
        missing["platforms"]
            .as_object_mut()
            .unwrap()
            .remove("darwin-x86_64");
        assert!(restore(app.handle(), missing).is_err());
        assert!(restore(app.handle(), offer("1.0.0", url))
            .unwrap()
            .is_none());
        assert!(restore(app.handle(), offer("2.0.0", url))
            .unwrap()
            .is_some());
    }
}
