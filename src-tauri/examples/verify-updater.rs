//! Offline macOS release gate. Uses only the checked-in public key, never a
//! key from the candidate or the signing environment. No network or install.
#[cfg(target_os = "macos")]
#[path = "../src/updater.rs"]
mod updater;

#[cfg(not(target_os = "macos"))]
fn main() {
    eprintln!("Run this check on macOS");
    std::process::exit(1);
}

#[cfg(target_os = "macos")]
fn main() -> Result<(), Box<dyn std::error::Error>> {
    use serde_json::Value;
    use std::{env, path::PathBuf};
    use tauri::test::{mock_builder, mock_context, noop_assets};
    use updater::{MAX_ARCHIVE, MAX_MANIFEST};

    let paths: Vec<_> = env::args_os().skip(1).map(PathBuf::from).collect();
    let [manifest, dir] = paths.as_slice() else {
        return Err("expected the candidate JSON path and release asset directory".into());
    };
    let version = env!("CARGO_PKG_VERSION");
    let candidate: Value = serde_json::from_slice(&bounded(manifest, MAX_MANIFEST)?)?;
    if candidate["version"] != version {
        return Err("candidate version differs from the release".into());
    }

    let overlay: Value = serde_json::from_str(include_str!("../tauri.updater.conf.json"))?;
    let config = overlay["plugins"]["updater"].clone();

    let mut context = mock_context(noop_assets());
    // Verify the exact build being packaged, not an upgrade from that build.
    // Each installed client still checks against its actual current version.
    context.package_info_mut().version = "0.0.0".parse()?;
    context
        .config_mut()
        .plugins
        .0
        .insert("updater".into(), config);
    let app = mock_builder().build(context)?;
    if !updater::register(app.handle())? {
        return Err("missing updater public key or unsafe updater configuration".into());
    }
    let update = updater::restore(app.handle(), candidate)
        .map_err(|_| "invalid updater candidate")?
        .ok_or("not a stable universal update")?;
    let name = format!("Voxloom_{version}_macos_universal.app.tar.gz");
    if !update
        .download_url
        .path()
        .ends_with(&format!("/v{version}/{name}"))
        || update.download_url.query().is_some()
        || update.download_url.fragment().is_some()
        || std::str::from_utf8(&bounded(&dir.join(format!("{name}.sig")), MAX_MANIFEST)?)?.trim()
            != update.signature
    {
        return Err("candidate does not match packaged assets".into());
    }
    update.verify(&bounded(&dir.join(name), MAX_ARCHIVE)?)?;
    println!("Verified updater archive and signed version {version}");
    Ok(())
}

#[cfg(target_os = "macos")]
fn bounded(path: &std::path::Path, limit: usize) -> std::io::Result<Vec<u8>> {
    use std::io::{Error, ErrorKind, Read};
    let file = std::fs::File::open(path)?;
    let metadata = file.metadata()?;
    let invalid = || {
        Error::new(
            ErrorKind::InvalidData,
            "empty, non-file or oversized updater input",
        )
    };
    if !metadata.is_file() || metadata.len() == 0 || metadata.len() > limit as u64 {
        return Err(invalid());
    }
    let mut bytes = Vec::with_capacity(metadata.len() as usize);
    file.take(limit as u64 + 1).read_to_end(&mut bytes)?;
    if bytes.len() as u64 != metadata.len() {
        return Err(invalid());
    }
    Ok(bytes)
}

#[cfg(all(test, target_os = "macos"))]
#[test]
fn final_candidate_limits_include_notes_and_json_whitespace() {
    use std::io::Write;
    use updater::{MAX_ARCHIVE, MAX_MANIFEST};
    let mut file = tempfile::NamedTempFile::new().unwrap();
    let mut json = br#"{"notes":"release notes"}"#.to_vec();
    json.resize(MAX_MANIFEST, b' ');
    file.write_all(&json).unwrap();
    assert_eq!(bounded(file.path(), MAX_MANIFEST).unwrap(), json);
    file.write_all(b" ").unwrap();
    assert!(bounded(file.path(), MAX_MANIFEST).is_err());
    file.as_file().set_len(MAX_ARCHIVE as u64 + 1).unwrap();
    assert!(bounded(file.path(), MAX_ARCHIVE).is_err());
}
