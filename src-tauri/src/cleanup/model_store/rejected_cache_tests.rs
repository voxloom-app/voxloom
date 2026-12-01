//! A failed hash is remembered like a successful one, so background status
//! polls during a download never re-hash an unchanged damaged model.

use super::*;
use sha2::{Digest, Sha256};
use std::cell::Cell;
use std::fs;

fn spec_for(root_name: &str, good: &[u8]) -> (CleanupModelStore, PathBuf, ModelSpec) {
    let root =
        crate::cleanup::test_support::test_root().join(format!("model-rejected-{root_name}"));
    let _ = fs::remove_dir_all(&root);
    fs::create_dir_all(&root).unwrap();
    let spec = ModelSpec {
        artifact: ArtifactSpec {
            sha256: Box::leak(format!("{:x}", Sha256::digest(good)).into_boxed_str()),
            size: good.len() as u64,
        },
        ..DEFAULT_MODEL
    };
    (CleanupModelStore::new(root.clone()), root, spec)
}

#[test]
fn an_unchanged_damaged_model_is_hashed_once() {
    let (store, root, spec) = spec_for("once", b"GGUFgood");
    fs::write(store.path_of(spec), b"GGUFevil").unwrap();
    let hashes = Cell::new(0);
    for _ in 0..5 {
        assert!(!store.available_with(spec, |path| {
            hashes.set(hashes.get() + 1);
            validate_artifact(path, spec.artifact).is_ok()
        }));
    }
    assert_eq!(
        hashes.get(),
        1,
        "status polls must reuse the failed verdict"
    );
    assert!(store.inner.lock().unwrap().verified.is_empty());
    let _ = fs::remove_dir_all(root);
}

/// Unix only, like `run_cache_tests`: Windows fingerprints are only size and
/// mtime, so a same-size rename within one clock tick keeps the fingerprint.
#[cfg(unix)]
#[test]
fn a_replaced_file_drops_the_failed_verdict() {
    let (store, root, spec) = spec_for("replaced", b"GGUFgood");
    let path = store.path_of(spec);
    fs::write(&path, b"GGUFevil").unwrap();
    assert!(!store.available_with(spec, |_| false));
    // A new file (rename gives a new inode and times) is hashed again.
    let fresh = root.join("fresh");
    fs::write(&fresh, b"GGUFgood").unwrap();
    fs::rename(&fresh, &path).unwrap();
    assert!(store.available_with(spec, |p| validate_artifact(p, spec.artifact).is_ok()));
    assert!(store.inner.lock().unwrap().rejected.is_empty());
    let _ = fs::remove_dir_all(root);
}

#[test]
fn an_app_write_drops_the_failed_verdict() {
    let (store, root, spec) = spec_for("app-write", b"GGUFgood");
    fs::write(store.path_of(spec), b"GGUFevil").unwrap();
    assert!(!store.available_with(spec, |_| false));
    assert!(!store.inner.lock().unwrap().rejected.is_empty());
    // Any app write (download or delete) forgets a failed verdict.
    drop(store.begin_write(spec).unwrap());
    assert!(store.inner.lock().unwrap().rejected.is_empty());
    let _ = fs::remove_dir_all(root);
}

#[test]
fn a_missing_model_forgets_its_failed_verdict() {
    let (store, root, spec) = spec_for("missing", b"GGUFgood");
    fs::write(store.path_of(spec), b"GGUFevil").unwrap();
    assert!(!store.available_with(spec, |_| false));
    fs::remove_file(store.path_of(spec)).unwrap();
    assert!(!store.available_with(spec, |_| panic!("nothing to hash")));
    assert!(store.inner.lock().unwrap().rejected.is_empty());
    let _ = fs::remove_dir_all(root);
}
