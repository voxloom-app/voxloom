//! App command ACL regressions run the REAL generated context on Tauri's mock
//! runtime. Same-named stubs isolate permission routing from OS side effects;
//! the shared-paste macOS probe additionally reaches production preflight.

use tauri::ipc::{CallbackFn, InvokeBody};
use tauri::test::{get_ipc_response, mock_builder, MockRuntime, INVOKE_KEY};
use tauri::webview::InvokeRequest;
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// The overlay's real window label (capabilities/overlay.json `windows`), so
/// the deny checks below hit the overlay capability, not an unknown window.
const OVERLAY: &str = "dictation-overlay";

#[tauri::command]
fn update_status() -> bool {
    true
}

#[tauri::command]
fn update_action() -> bool {
    true
}

#[test]
fn update_controls_are_main_and_settings_only() {
    let app = mock_builder()
        .invoke_handler(tauri::generate_handler![update_status, update_action])
        .build(crate::app_context())
        .unwrap();
    for (label, page, allowed) in [
        ("main", "index.html", true),
        ("settings", "settings.html", true),
        (OVERLAY, "overlay.html", false),
        ("unknown", "index.html", false),
    ] {
        let window = WebviewWindowBuilder::new(&app, label, WebviewUrl::App(page.into()))
            .build()
            .unwrap();
        for cmd in ["update_status", "update_action"] {
            let reply = get_ipc_response(
                &window,
                InvokeRequest {
                    cmd: cmd.into(),
                    callback: CallbackFn(0),
                    error: CallbackFn(1),
                    url: window.url().unwrap(),
                    body: InvokeBody::Json(serde_json::json!({})),
                    headers: Default::default(),
                    invoke_key: INVOKE_KEY.to_string(),
                },
            );
            if allowed {
                assert!(reply.unwrap().deserialize::<bool>().unwrap());
            } else {
                assert!(reply.unwrap_err().as_str().unwrap().contains("not allowed"));
            }
        }
    }
}

#[tauri::command]
fn app_menu_set_locale(locale: String) -> String {
    locale
}

#[test]
fn localized_app_menu_is_main_and_settings_only() {
    for (label, page, allowed) in [
        ("main", "index.html", true),
        ("settings", "settings.html", true),
        (OVERLAY, "overlay.html", false),
    ] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![app_menu_set_locale])
            .build(crate::app_context())
            .unwrap();
        let window = WebviewWindowBuilder::new(&app, label, WebviewUrl::App(page.into()))
            .build()
            .unwrap();
        let response = get_ipc_response(
            &window,
            InvokeRequest {
                cmd: "app_menu_set_locale".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: window.url().unwrap(),
                body: InvokeBody::Json(serde_json::json!({ "locale": "fr" })),
                headers: Default::default(),
                invoke_key: INVOKE_KEY.to_string(),
            },
        );
        if allowed {
            assert_eq!(
                response.unwrap().deserialize::<String>().unwrap(),
                "fr",
                "{label}"
            );
        } else {
            assert!(response
                .unwrap_err()
                .as_str()
                .unwrap()
                .contains("not allowed"));
        }
    }
}

#[test]
fn localized_app_menu_production_handler_validates_before_native_work() {
    for (label, page) in [
        ("main", "index.html"),
        ("settings", "settings.html"),
        (OVERLAY, "overlay.html"),
    ] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![
                crate::app_menu::app_menu_set_locale
            ])
            .build(crate::app_context())
            .unwrap();
        // MockRuntime disables the default macOS menu: this reaches production
        // preflight without NSApplication, permission prompts or an app launch.
        let window = WebviewWindowBuilder::new(&app, label, WebviewUrl::App(page.into()))
            .build()
            .unwrap();
        for locale in [
            serde_json::json!("en"),
            serde_json::json!("fr"),
            serde_json::json!("es"),
            serde_json::json!("de"),
            serde_json::json!("it"),
            serde_json::json!("pt-BR"),
            serde_json::json!("ja"),
            serde_json::json!("ko"),
            serde_json::json!("zh-Hans"),
            serde_json::json!("zh-Hant"),
            serde_json::json!("pl"),
            serde_json::json!("nl"),
            serde_json::json!("uk"),
            serde_json::json!("ru"),
            serde_json::json!("id"),
            serde_json::json!("hi"),
            serde_json::json!("bn"),
            serde_json::json!("pa-Guru"),
            serde_json::json!("ar"),
            serde_json::json!("ur"),
            serde_json::json!("pa-Arab"),
            serde_json::json!("AR"),
            serde_json::json!("ar-EG"),
            serde_json::json!("ur-PK"),
            serde_json::json!("pa-Arab-u-nu-latn"),
            serde_json::json!({ "ar": null }),
            serde_json::json!({ "ur": null }),
            serde_json::json!({ "pa-Arab": null }),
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
            serde_json::json!("de-AT"),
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
            serde_json::json!("system"),
            serde_json::json!({ "en": null }),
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
            serde_json::json!(true),
            serde_json::json!(17),
        ] {
            let response = get_ipc_response(
                &window,
                InvokeRequest {
                    cmd: "app_menu_set_locale".into(),
                    callback: CallbackFn(0),
                    error: CallbackFn(1),
                    url: window.url().unwrap(),
                    body: InvokeBody::Json(serde_json::json!({ "locale": locale })),
                    headers: Default::default(),
                    invoke_key: INVOKE_KEY.to_string(),
                },
            );
            if label == OVERLAY {
                assert!(response
                    .unwrap_err()
                    .as_str()
                    .unwrap()
                    .contains("not allowed"));
            } else if matches!(
                locale.as_str(),
                Some(
                    "en" | "fr"
                        | "es"
                        | "de"
                        | "it"
                        | "pt-BR"
                        | "ja"
                        | "ko"
                        | "zh-Hans"
                        | "zh-Hant"
                        | "pl"
                        | "nl"
                        | "uk"
                        | "ru"
                        | "id"
                        | "hi"
                        | "bn"
                        | "pa-Guru"
                        | "ar"
                        | "ur"
                        | "pa-Arab"
                )
            ) {
                #[cfg(target_os = "macos")]
                assert_eq!(response.unwrap_err(), "application menu is not initialized");
                #[cfg(not(target_os = "macos"))]
                assert_eq!(
                    response.unwrap().deserialize::<String>().unwrap(),
                    "unsupported"
                );
            } else {
                let error = response.unwrap_err();
                let expected = if locale.is_string() {
                    "unknown variant"
                } else {
                    "expected a string"
                };
                assert!(error.as_str().unwrap().contains(expected), "{error}");
            }
        }
    }
}

#[tauri::command]
fn setup_query_permissions() {}
#[tauri::command]
fn setup_request_permission() {}
#[tauri::command]
fn setup_open_permission_settings() {}
#[tauri::command]
fn setup_model_readiness() {}

#[test]
fn guided_setup_adapters_are_main_only() {
    for command in [
        "setup_query_permissions",
        "setup_request_permission",
        "setup_open_permission_settings",
        "setup_model_readiness",
    ] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![
                setup_query_permissions,
                setup_request_permission,
                setup_open_permission_settings,
                setup_model_readiness
            ])
            .build(crate::app_context())
            .unwrap();
        assert_eq!(invoke_command(&app, "main", "index.html", command), Ok(()));
        assert!(invoke_command(&app, "settings", "settings.html", command)
            .unwrap_err()
            .contains("not allowed"));
        assert!(invoke_command(&app, OVERLAY, "overlay.html", command)
            .unwrap_err()
            .contains("not allowed"));
    }
}

#[tauri::command]
fn store_backup(store: String) -> Result<Option<String>, String> {
    Ok(Some(format!("stub-{store}")))
}

#[tauri::command]
fn history_load() {}
#[tauri::command]
fn history_save() {}

#[test]
fn history_storage_commands_remain_main_only() {
    for command in ["history_load", "history_save"] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![history_load, history_save])
            .build(crate::app_context())
            .unwrap();
        assert_eq!(invoke_command(&app, "main", "index.html", command), Ok(()));
        assert!(invoke_command(&app, "settings", "settings.html", command)
            .unwrap_err()
            .contains("not allowed"));
        assert!(invoke_command(&app, OVERLAY, "overlay.html", command)
            .unwrap_err()
            .contains("not allowed"));
    }
}

#[tauri::command]
fn cleanup_run() {}

#[tauri::command]
fn cleanup_model_status() {}

#[tauri::command]
fn cleanup_prewarm() {}

#[tauri::command]
fn cleanup_prewarm_disarm() {}

#[tauri::command]
fn cleanup_download_model() {}

#[tauri::command]
fn cleanup_cancel_download() {}

#[tauri::command]
fn cleanup_delete_model() {}

#[tauri::command]
fn lone_key_arm() {}

#[tauri::command]
fn lone_key_disarm() {}

#[tauri::command]
fn lone_key_request_access() {}

fn invoke_from(app: &tauri::App<MockRuntime>, label: &str, page: &str) -> Result<(), String> {
    invoke_command(app, label, page, "store_backup")
}

fn invoke_command(
    app: &tauri::App<MockRuntime>,
    label: &str,
    page: &str,
    command: &str,
) -> Result<(), String> {
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App(page.into()))
        .build()
        .expect("window");
    let url = window.url().expect("url");
    get_ipc_response(
        &window,
        InvokeRequest {
            cmd: command.into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url,
            body: InvokeBody::Json(serde_json::json!({ "store": "settings" })),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    )
    .map(|_| ())
    .map_err(|e| format!("{e:?}"))
}

#[test]
fn cleanup_models_are_available_in_settings_but_worker_execution_is_main_only() {
    for command in [
        "cleanup_run",
        "cleanup_prewarm",
        "cleanup_prewarm_disarm",
        "cleanup_model_status",
        "cleanup_download_model",
        "cleanup_cancel_download",
        "cleanup_delete_model",
    ] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![
                cleanup_run,
                cleanup_prewarm,
                cleanup_prewarm_disarm,
                cleanup_model_status,
                cleanup_download_model,
                cleanup_cancel_download,
                cleanup_delete_model
            ])
            .build(crate::app_context())
            .expect("mock app");
        assert_eq!(invoke_command(&app, "main", "index.html", command), Ok(()));
        let settings = invoke_command(&app, "settings", "settings.html", command);
        if matches!(
            command,
            "cleanup_run" | "cleanup_prewarm" | "cleanup_prewarm_disarm"
        ) {
            assert!(settings.unwrap_err().contains("not allowed"));
        } else {
            assert_eq!(settings, Ok(()));
        }
        assert!(invoke_command(&app, OVERLAY, "overlay.html", command)
            .unwrap_err()
            .contains("not allowed"));
    }
}

#[test]
fn store_backup_is_granted_to_main_only() {
    let app = mock_builder()
        .invoke_handler(tauri::generate_handler![store_backup])
        .build(crate::app_context())
        .expect("mock app");
    assert_eq!(invoke_from(&app, "main", "index.html"), Ok(()));
    let settings = invoke_from(&app, "settings", "settings.html").unwrap_err();
    assert!(settings.contains("not allowed"), "{settings}");
    let overlay = invoke_from(&app, OVERLAY, "overlay.html").unwrap_err();
    assert!(overlay.contains("not allowed"), "{overlay}");
}

#[tauri::command]
fn stt_prepare() {}
#[tauri::command]
fn stt_transcribe() {}
#[tauri::command]
fn stt_cancel() {}
#[tauri::command]
fn stt_release() {}
#[tauri::command]
fn stt_list_models() {}
#[tauri::command]
fn stt_model_status() {}
#[tauri::command]
fn stt_download_model() {}
#[tauri::command]
fn stt_cancel_download() {}

#[test]
fn stt_execution_is_main_only_and_settings_has_only_inventory() {
    for command in [
        "stt_prepare",
        "stt_transcribe",
        "stt_cancel",
        "stt_release",
        "stt_list_models",
        "stt_model_status",
        "stt_download_model",
        "stt_cancel_download",
    ] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![
                stt_prepare,
                stt_transcribe,
                stt_cancel,
                stt_release,
                stt_list_models,
                stt_model_status,
                stt_download_model,
                stt_cancel_download
            ])
            .build(crate::app_context())
            .unwrap();
        assert_eq!(
            invoke_command(&app, "main", "index.html", command),
            Ok(()),
            "{command}"
        );
        let settings = invoke_command(&app, "settings", "settings.html", command);
        if matches!(
            command,
            "stt_prepare" | "stt_transcribe" | "stt_cancel" | "stt_release"
        ) {
            assert!(settings.unwrap_err().contains("not allowed"), "{command}");
        } else {
            assert_eq!(settings, Ok(()), "{command}");
        }
        assert!(
            invoke_command(&app, OVERLAY, "overlay.html", command)
                .unwrap_err()
                .contains("not allowed"),
            "{command}"
        );
    }
}

#[tauri::command]
fn delivery_snapshot_target() {}
#[tauri::command]
fn delivery_validate_target() {}
#[tauri::command]
fn delivery_insert_text() {}
#[tauri::command]
fn delivery_paste_binding() {}
#[tauri::command]
fn delivery_paste_text() {}
#[tauri::command]
fn delivery_paste_target() {}

#[test]
fn delivery_commands_are_main_only() {
    for command in [
        "delivery_snapshot_target",
        "delivery_validate_target",
        "delivery_insert_text",
        "delivery_paste_binding",
        "delivery_paste_text",
        "delivery_paste_target",
    ] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![
                delivery_snapshot_target,
                delivery_validate_target,
                delivery_insert_text,
                delivery_paste_binding,
                delivery_paste_text,
                delivery_paste_target
            ])
            .build(crate::app_context())
            .expect("mock app");
        assert_eq!(
            invoke_command(&app, "main", "index.html", command),
            Ok(()),
            "{command} must be reachable from main",
        );
        for (label, page) in [("settings", "settings.html"), (OVERLAY, "overlay.html")] {
            let denied = invoke_command(&app, label, page, command).unwrap_err();
            assert!(
                denied.contains("not allowed"),
                "{label}: {command}: {denied}"
            );
        }
    }
}

#[cfg(target_os = "macos")]
#[test]
fn shared_paste_ipc_reaches_native_preflight_from_main() {
    // Use the production handler and generated app authority. A missing token
    // exits before OS observation, clipboard access or key-event dispatch.
    let app = mock_builder()
        .invoke_handler(tauri::generate_handler![
            crate::delivery::delivery_paste_target
        ])
        .build(crate::app_context())
        .expect("mock app");
    let window = WebviewWindowBuilder::new(&app, "main", WebviewUrl::App("index.html".into()))
        .build()
        .expect("main window");
    let response = get_ipc_response(
        &window,
        InvokeRequest {
            cmd: "delivery_paste_target".into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: window.url().expect("url"),
            body: InvokeBody::Json(serde_json::json!({
                "text": "synthetic ACL fixture",
                "intended": crate::delivery::TargetSnapshotDto::unavailable("ACL fixture", 1),
            })),
            headers: Default::default(),
            invoke_key: INVOKE_KEY.to_string(),
        },
    );
    assert_eq!(
        response.expect_err("missing native authority must refuse before dispatch"),
        serde_json::json!("delivery-safe-refusal:completion token required"),
        "main IPC must reach native preflight, not be rejected by the command ACL",
    );
}

#[test]
fn lone_key_commands_are_main_only() {
    for command in ["lone_key_arm", "lone_key_disarm", "lone_key_request_access"] {
        let app = mock_builder()
            .invoke_handler(tauri::generate_handler![
                lone_key_arm,
                lone_key_disarm,
                lone_key_request_access
            ])
            .build(crate::app_context())
            .expect("mock app");
        assert_eq!(invoke_command(&app, "main", "index.html", command), Ok(()));
        for (label, page) in [("settings", "settings.html"), (OVERLAY, "overlay.html")] {
            let denied = invoke_command(&app, label, page, command).unwrap_err();
            assert!(denied.contains("not allowed"), "{label}: {denied}");
        }
    }
}
