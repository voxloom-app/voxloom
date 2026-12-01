//! Serialized native-producer fixtures for the frontend recovery regression.
//! Set VOXLOOM_CLEANUP_DOWNLOAD_WIRE to an owned output path when running
//! this test, then pass that same path to cleanupDownloadWire.test.tsx.
use super::catalog::{DEFAULT_MODEL, QUALITY_MODEL};
use super::*;
use sha2::{Digest, Sha256};
use std::fs;

#[test]
fn status_does_not_hash_or_offer_a_model_while_its_write_guard_is_held() {
    let root = crate::cleanup::test_support::test_root().join("download-status-write-guard");
    fs::create_dir_all(&root).unwrap();
    let store = CleanupModelStore::new(root.clone());
    fs::write(
        store.path_of(DEFAULT_MODEL),
        b"GGUF synthetic writing fixture",
    )
    .unwrap();
    let guard = store.begin_write(DEFAULT_MODEL).unwrap();
    assert!(!store.available_with(DEFAULT_MODEL, |_| panic!(
        "must not hash an in-flight replacement"
    )));
    assert!(!store.status().available);
    drop(guard);
    assert!(store.available_with(DEFAULT_MODEL, |_| true));
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn status_rechecks_availability_when_a_download_settles_during_the_read() {
    let root = crate::cleanup::test_support::test_root().join("download-status-settlement");
    fs::create_dir_all(&root).unwrap();
    let body = b"GGUF synthetic settlement fixture";
    let spec = ModelSpec {
        artifact: ArtifactSpec {
            size: body.len() as u64,
            sha256: Box::leak(format!("{:x}", Sha256::digest(body)).into_boxed_str()),
        },
        ..DEFAULT_MODEL
    };
    let store = CleanupModelStore::with_catalog(root.clone(), Box::leak(Box::new([spec])));
    let mut completed = false;
    let status = store.status_with(|spec| {
        let available = store.available_for(spec);
        if !completed {
            // Complete the real download lifecycle between the disk verdict
            // and the native transfer snapshot. Preinstalled synthetic bytes
            // keep the download entirely network/model-free.
            fs::write(store.path_of(spec), body).unwrap();
            store
                .download_from(spec, crate::model_fetch::shared_agent(), |_| {}, |_| Ok(()))
                .unwrap();
            completed = true;
        }
        available
    });
    assert!(completed);
    assert!(status.download.is_none());
    assert!(
        status.available,
        "settled status must not retain the pre-download missing verdict"
    );
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn deletion_orders_after_download_settlement() {
    let body = b"GGUF synthetic deletion fixture";
    let artifact = ArtifactSpec {
        size: body.len() as u64,
        sha256: Box::leak(format!("{:x}", Sha256::digest(body)).into_boxed_str()),
    };
    let catalog = Box::leak(Box::new([
        ModelSpec {
            artifact,
            ..DEFAULT_MODEL
        },
        ModelSpec {
            artifact,
            ..QUALITY_MODEL
        },
    ]));
    let root = crate::cleanup::test_support::test_root().join("download-deletion-wire");
    fs::create_dir_all(&root).unwrap();
    let store = CleanupModelStore::with_catalog(root.clone(), catalog);
    let spec = catalog[1];
    fs::write(store.path_of(spec), body).unwrap();
    store
        .download_from(spec, crate::model_fetch::shared_agent(), |_| {}, |_| Ok(()))
        .unwrap();
    // The successful invoke reply may remain in transit after native settlement.
    let installed = store.status();
    let deleted = store.delete(spec.id).unwrap();
    assert!(installed.models[1].available);
    assert!(!deleted.models[1].available);
    assert!(!store.path_of(spec).exists());
    if let Some(path) = std::env::var_os("VOXLOOM_DELETION_WIRE") {
        fs::write(
            path,
            serde_json::to_vec_pretty(&serde_json::json!({
                "installed": installed, "deleted": deleted,
            }))
            .unwrap(),
        )
        .unwrap();
    }
    fs::remove_dir_all(root).unwrap();
    assert!(
        deleted.download_revision > installed.download_revision,
        "a deletion must fence an earlier successful download reply"
    );
}

#[test]
fn download_recovery_wire() {
    let body = b"GGUF synthetic wire fixture";
    let artifact = ArtifactSpec {
        size: body.len() as u64,
        sha256: Box::leak(format!("{:x}", Sha256::digest(body)).into_boxed_str()),
    };
    let catalog = Box::leak(Box::new([
        ModelSpec {
            artifact,
            ..DEFAULT_MODEL
        },
        ModelSpec {
            artifact,
            ..QUALITY_MODEL
        },
    ]));
    let root = crate::cleanup::test_support::test_root().join("download-recovery-wire");
    fs::create_dir_all(&root).unwrap();
    let store = CleanupModelStore::with_catalog(root.clone(), catalog);
    let mut fixtures = Vec::new();
    for spec in catalog.iter().copied() {
        fs::write(store.path_of(spec), body).unwrap();
        let mut active = serde_json::Value::Null;
        let mut progress = serde_json::Value::Null;
        store
            .download_from(
                spec,
                crate::model_fetch::shared_agent(),
                |p| {
                    progress = serde_json::to_value(p).unwrap();
                },
                |_| {
                    active = serde_json::to_value(store.status()).unwrap();
                    Ok(())
                },
            )
            .unwrap();
        let settled = serde_json::to_value(store.status()).unwrap();
        assert_eq!(active["download"]["modelId"], spec.id);
        assert!(active["download"]["ratio"].as_f64().unwrap() < 1.0);
        assert_eq!(progress["ratio"], 1.0);
        assert!(settled["download"].is_null());
        assert!(settled["downloadRevision"].as_u64() > active["downloadRevision"].as_u64());
        fixtures.push(
            serde_json::json!({ "active": active, "progress": progress, "settled": settled }),
        );
    }
    if let Some(path) = std::env::var_os("VOXLOOM_CLEANUP_DOWNLOAD_WIRE") {
        fs::write(path, serde_json::to_vec_pretty(&fixtures).unwrap()).unwrap();
    }
    fs::remove_dir_all(root).unwrap();
}
