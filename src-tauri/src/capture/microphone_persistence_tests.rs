use super::*;

fn identity(uid: &str) -> cpal::DeviceId {
    // A host enum and synthetic UID only: no host/device/permission API runs.
    cpal::DeviceId(cpal::ALL_HOSTS[0], uid.to_owned())
}

#[test]
fn saved_selection_never_rebinds_to_remaining_device_after_restart() {
    let chosen = identity("chosen-101");
    let remaining = identity("remaining-202");
    let mut first = RegistryState::default();
    reconcile_devices(
        &mut first,
        vec![
            (chosen.clone(), "Chosen microphone".into()),
            (remaining.clone(), "Remaining microphone".into()),
        ],
    )
    .unwrap();
    let saved = descriptors(&first)[0].id.clone();
    assert_eq!(resolve_registered(&first, &saved), Ok(Some(chosen.clone())));

    let mut restarted = RegistryState::default();
    reconcile_devices(
        &mut restarted,
        vec![(remaining, "Remaining microphone".into())],
    )
    .unwrap();
    let resolved = resolve_registered(&restarted, &saved);
    assert!(
        resolved == Ok(None) || resolved == Ok(Some(chosen)),
        "saved selection silently rebound: {resolved:?}"
    );
}

#[test]
fn legacy_or_unknown_selection_falls_back_to_system_default() {
    let mut state = RegistryState::default();
    reconcile_devices(
        &mut state,
        vec![(identity("current"), "Desk microphone".into())],
    )
    .unwrap();
    for saved in [
        "input-1",
        "input-404",
        "Built-in Mic",
        "input-v1:unknown:private-uid",
    ] {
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
fn a_matched_selection_never_falls_back() {
    let chosen = identity("chosen");
    let opened = registered_or_system_default(Some(chosen.clone()), Ok, || {
        panic!("a matched selection must not use System default")
    });
    assert_eq!(opened, Ok(chosen));
}

#[test]
fn a_microphone_unplugged_this_session_falls_back_to_system_default() {
    let chosen = identity("chosen");
    let mut state = RegistryState::default();
    reconcile_devices(&mut state, vec![(chosen, "Desk microphone".into())]).unwrap();
    let saved = descriptors(&state)[0].id.clone();
    reconcile_devices(&mut state, vec![]).unwrap();
    let registered = resolve_registered(&state, &saved).unwrap();
    assert_eq!(registered, None);
    let opened = registered_or_system_default(
        registered,
        |_| panic!("an unplugged selection must not resolve a device"),
        || Ok("system default"),
    );
    assert_eq!(opened, Ok("system default"));
}

#[test]
fn saved_selection_survives_restart_reordering_and_label_change() {
    let chosen = identity("chosen:opaque/\"uid\"\\雪");
    let other = identity("other");
    let mut first = RegistryState::default();
    reconcile_devices(
        &mut first,
        vec![
            (chosen.clone(), "Old label".into()),
            (other.clone(), "Other".into()),
        ],
    )
    .unwrap();
    let saved = descriptors(&first)[0].id.clone();

    let mut restarted = RegistryState::default();
    reconcile_devices(
        &mut restarted,
        vec![(other, "Other".into()), (chosen.clone(), "Renamed".into())],
    )
    .unwrap();
    assert_eq!(resolve_registered(&restarted, &saved), Ok(Some(chosen)));
    assert_eq!(descriptors(&restarted)[1].id, saved);
    assert_eq!(descriptors(&restarted)[1].label, "Renamed");
}

#[test]
fn pinned_cpal_device_id_display_preserves_host_and_opaque_uid() {
    #[cfg(target_os = "macos")]
    let host = cpal::HostId::CoreAudio;
    #[cfg(target_os = "windows")]
    let host = cpal::HostId::Wasapi;
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let host = cpal::ALL_HOSTS[0];

    let uid = "opaque:uid/\"quotes\"\\雪";
    let device_id = cpal::DeviceId(host, uid.into());
    let serialized = device_id.to_string();
    assert_eq!(serialized, format!("{}:{uid}", host));
    assert_eq!(serialized.parse::<cpal::DeviceId>().unwrap(), device_id);
    let mut state = RegistryState::default();
    reconcile_devices(
        &mut state,
        vec![(device_id.clone(), "Readable microphone".into())],
    )
    .unwrap();
    let descriptor = &descriptors(&state)[0];
    assert_eq!(descriptor.id, format!("input-v1:{serialized}"));
    assert_eq!(
        resolve_registered(&state, &descriptor.id),
        Ok(Some(device_id))
    );
}
