//! Persistent selection IDs and process-local disconnect tombstones.
//! No host/device IO: enumeration is supplied by the stream adapter.

use std::hash::Hash;
use std::sync::Mutex;

const MAX_DEVICE_TOMBSTONES: usize = 32;

#[derive(Clone, Debug, Eq, PartialEq, serde::Serialize)]
pub struct InputDeviceDescriptor {
    pub available: bool,
    pub id: String,
    pub label: String,
}

struct RegistryEntry<T> {
    descriptor: InputDeviceDescriptor,
    identity: T,
}

pub(super) struct RegistryState<T> {
    entries: Vec<RegistryEntry<T>>,
}

impl<T> Default for RegistryState<T> {
    fn default() -> Self {
        Self {
            entries: Vec::new(),
        }
    }
}

pub(super) fn descriptors<T>(state: &RegistryState<T>) -> Vec<InputDeviceDescriptor> {
    state
        .entries
        .iter()
        .map(|entry| entry.descriptor.clone())
        .collect()
}

pub(super) fn refresh_registry<T: Clone + Eq + Hash + std::fmt::Display, R>(
    registry: &Mutex<RegistryState<T>>,
    enumerate: impl FnOnce() -> Result<Vec<(T, String)>, String>,
    inspect: impl FnOnce(&RegistryState<T>) -> Result<R, String>,
) -> Result<R, String> {
    // Enumeration occurs while holding the registry lock. A slow older
    // snapshot therefore cannot reconcile after a newer list or resolve.
    let mut state = registry.lock().unwrap();
    let devices = enumerate()?;
    reconcile_devices(&mut state, devices)?;
    inspect(&state)
}

fn reconcile_devices<T: Clone + Eq + Hash + std::fmt::Display>(
    state: &mut RegistryState<T>,
    devices: Vec<(T, String)>,
) -> Result<(), String> {
    let unique: std::collections::HashSet<_> =
        devices.iter().map(|(identity, _)| identity).collect();
    if unique.len() != devices.len() {
        return Err(String::from(
            "capture-unavailable: duplicate microphone UID",
        ));
    }

    for entry in &mut state.entries {
        entry.descriptor.available = false;
    }
    for (identity, label) in devices {
        if let Some(entry) = state
            .entries
            .iter_mut()
            .find(|entry| entry.identity == identity)
        {
            entry.descriptor.available = true;
            entry.descriptor.label = label;
        } else {
            // CPAL 0.17.3 Display includes the host and its stable opaque UID.
            // Never persist an enumeration position or a process-local counter.
            let id = format!("input-v1:{identity}");
            state.entries.push(RegistryEntry {
                descriptor: InputDeviceDescriptor {
                    available: true,
                    id,
                    label,
                },
                identity,
            });
        }
    }
    prune_tombstones(state);
    Ok(())
}

fn prune_tombstones<T>(state: &mut RegistryState<T>) {
    while state
        .entries
        .iter()
        .filter(|entry| !entry.descriptor.available)
        .count()
        > MAX_DEVICE_TOMBSTONES
    {
        if let Some(position) = state
            .entries
            .iter()
            .position(|entry| !entry.descriptor.available)
        {
            state.entries.remove(position);
        }
    }
}

/// `Ok(Some(identity))`: the saved ID is present and currently available.
/// `Ok(None)`: this process never enumerated the saved ID, or the device was
/// seen this session and has since been unplugged. Callers open System default
/// and keep the setting so the chosen microphone is used again once it is back.
pub(super) fn resolve_registered<T: Clone>(
    state: &RegistryState<T>,
    id: &str,
) -> Result<Option<T>, String> {
    match state.entries.iter().find(|entry| entry.descriptor.id == id) {
        Some(entry) if entry.descriptor.available => Ok(Some(entry.identity.clone())),
        _ => Ok(None),
    }
}

/// An unavailable or unmatched saved selection quietly uses System default.
/// The setting is kept, so the chosen microphone is used again once it is
/// connected. The log never names the saved identifier.
pub(super) fn registered_or_system_default<T, D>(
    registered: Option<T>,
    resolve: impl FnOnce(T) -> Result<D, String>,
    system_default: impl FnOnce() -> Result<D, String>,
) -> Result<D, String> {
    match registered {
        Some(identity) => resolve(identity),
        None => {
            eprintln!("[capture] saved microphone not found; using System default");
            system_default()
        }
    }
}

#[cfg(test)]
#[path = "microphone_persistence_tests.rs"]
mod microphone_persistence_tests;

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    #[test]
    fn duplicate_labels_receive_distinct_opaque_ids() {
        let mut state = RegistryState::default();
        reconcile_devices(
            &mut state,
            vec![(1, String::from("USB Mic")), (2, String::from("USB Mic"))],
        )
        .unwrap();
        let listed = descriptors(&state);
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].label, listed[1].label);
        assert_ne!(listed[0].id, listed[1].id);
    }

    #[test]
    fn label_change_preserves_identity() {
        let mut state = RegistryState::default();
        reconcile_devices(&mut state, vec![(7, String::from("Old label"))]).unwrap();
        let id = state.entries[0].descriptor.id.clone();
        reconcile_devices(&mut state, vec![(7, String::from("New label"))]).unwrap();
        assert_eq!(state.entries[0].descriptor.id, id);
        assert_eq!(state.entries[0].descriptor.label, "New label");
        assert!(state.entries[0].descriptor.available);
    }

    #[test]
    fn same_uid_reconnects_to_original_opaque_id() {
        let mut state = RegistryState::default();
        reconcile_devices(&mut state, vec![(9, String::from("Travel Mic"))]).unwrap();
        let id = state.entries[0].descriptor.id.clone();
        reconcile_devices(&mut state, vec![]).unwrap();
        assert!(!state.entries[0].descriptor.available);

        reconcile_devices(&mut state, vec![(9, String::from("Travel Mic"))]).unwrap();
        let listed = descriptors(&state);
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].id, id);
        assert!(listed[0].available);
    }

    #[test]
    fn changed_native_identity_gets_new_id_without_replacing_stale_one() {
        let mut state = RegistryState::default();
        reconcile_devices(&mut state, vec![(9, String::from("Travel Mic"))]).unwrap();
        let original_id = state.entries[0].descriptor.id.clone();
        reconcile_devices(&mut state, vec![]).unwrap();

        reconcile_devices(&mut state, vec![(10, String::from("Travel Mic"))]).unwrap();
        let listed = descriptors(&state);
        assert_eq!(listed.len(), 2);
        assert_eq!(listed[0].id, original_id);
        assert!(!listed[0].available);
        assert!(listed[1].available);
        assert_ne!(listed[1].id, original_id);
    }

    #[test]
    fn uid_replacement_without_empty_snapshot_never_rebinds_old_id() {
        let mut state = RegistryState::default();
        reconcile_devices(&mut state, vec![(9, String::from("Travel Mic"))]).unwrap();
        let original_id = state.entries[0].descriptor.id.clone();

        reconcile_devices(&mut state, vec![(10, String::from("Travel Mic"))]).unwrap();

        assert_eq!(state.entries.len(), 2);
        assert_eq!(state.entries[0].descriptor.id, original_id);
        assert!(!state.entries[0].descriptor.available);
        assert_ne!(state.entries[1].descriptor.id, original_id);
        assert!(state.entries[1].descriptor.available);
    }

    #[test]
    fn duplicate_uid_fails_without_mutating_registry() {
        let mut state = RegistryState::default();
        reconcile_devices(&mut state, vec![(7, String::from("Original"))]).unwrap();
        let before = descriptors(&state);

        let error = reconcile_devices(
            &mut state,
            vec![
                (8, String::from("Duplicate A")),
                (8, String::from("Duplicate B")),
            ],
        )
        .unwrap_err();

        assert!(error.contains("duplicate microphone UID"));
        assert_eq!(descriptors(&state), before);
    }

    #[test]
    fn enumeration_failure_preserves_registry_state() {
        let registry = Mutex::new(RegistryState::default());
        refresh_registry(
            &registry,
            || Ok(vec![(7, String::from("Original"))]),
            |_| Ok(()),
        )
        .unwrap();
        let before = descriptors(&registry.lock().unwrap());

        let error = refresh_registry(
            &registry,
            || Err(String::from("capture-unavailable: unreadable UID")),
            |_| Ok(()),
        )
        .unwrap_err();

        assert!(error.contains("unreadable UID"));
        assert_eq!(descriptors(&registry.lock().unwrap()), before);
    }

    #[test]
    fn missing_and_unknown_ids_fall_back_to_system_default() {
        let mut state = RegistryState::default();
        reconcile_devices(&mut state, vec![(11, String::from("Desk Mic"))]).unwrap();
        let id = state.entries[0].descriptor.id.clone();
        reconcile_devices(&mut state, vec![]).unwrap();

        for saved in [id.as_str(), "input-404"] {
            let registered = resolve_registered(&state, saved).unwrap();
            assert_eq!(registered, None, "{saved}");
            let opened = registered_or_system_default(
                registered,
                |_| panic!("an unmatched selection must not resolve a device"),
                || Ok("system default"),
            );
            assert_eq!(opened, Ok("system default"), "{saved}");
        }
    }

    #[test]
    fn tombstones_are_bounded_and_distinct_uids_never_reuse_ids() {
        let mut state = RegistryState::default();
        let cycles = MAX_DEVICE_TOMBSTONES + 10;
        let mut issued = Vec::new();

        for native_id in 0..cycles {
            reconcile_devices(&mut state, vec![(native_id, format!("Mic {native_id}"))]).unwrap();
            issued.push(state.entries.last().unwrap().descriptor.id.clone());
            reconcile_devices(&mut state, vec![]).unwrap();
        }

        assert_eq!(state.entries.len(), MAX_DEVICE_TOMBSTONES);
        let unique: std::collections::HashSet<_> = issued.iter().collect();
        assert_eq!(unique.len(), cycles);
        assert!(state
            .entries
            .iter()
            .all(|entry| !entry.descriptor.available));
    }

    #[test]
    fn enumeration_and_reconciliation_are_serialized() {
        use std::sync::mpsc;
        use std::thread;

        let registry = Arc::new(Mutex::new(RegistryState::default()));
        let (first_started_tx, first_started_rx) = mpsc::channel();
        let (release_first_tx, release_first_rx) = mpsc::channel();
        let first_registry = Arc::clone(&registry);
        let first = thread::spawn(move || {
            refresh_registry(
                &first_registry,
                || {
                    first_started_tx.send(()).unwrap();
                    release_first_rx.recv().unwrap();
                    Ok(vec![(1, String::from("Older snapshot"))])
                },
                |_| Ok(()),
            )
            .unwrap();
        });

        first_started_rx.recv().unwrap();
        let (second_attempt_tx, second_attempt_rx) = mpsc::channel();
        let (second_started_tx, second_started_rx) = mpsc::channel();
        let second_registry = Arc::clone(&registry);
        let second = thread::spawn(move || {
            second_attempt_tx.send(()).unwrap();
            refresh_registry(
                &second_registry,
                || {
                    second_started_tx.send(()).unwrap();
                    Ok(vec![(2, String::from("Newer snapshot"))])
                },
                |_| Ok(()),
            )
            .unwrap();
        });

        second_attempt_rx.recv().unwrap();
        assert!(second_started_rx
            .recv_timeout(std::time::Duration::from_millis(50))
            .is_err());
        release_first_tx.send(()).unwrap();
        first.join().unwrap();
        second.join().unwrap();

        let state = registry.lock().unwrap();
        let available: Vec<_> = descriptors(&state)
            .into_iter()
            .filter(|device| device.available)
            .collect();
        assert_eq!(available.len(), 1);
        assert_eq!(available[0].label, "Newer snapshot");
    }
}
