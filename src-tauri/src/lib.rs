#[cfg(test)]
mod acl_tests;
mod app_menu;
#[cfg(test)]
mod bundle_locale_tests;
mod cancel_scope;
mod capture;
mod cleanup;
mod delivery;
mod dictionary;
mod history;
mod hold_release;
mod lone_key;
mod model_fetch;
mod overlay;
mod overlay_placement;
mod settings;
mod settings_window;
mod setup_permissions;
mod store_backup;
mod store_read;
mod stt;
mod tap_guard;
mod tap_thread;
#[cfg(target_os = "macos")]
mod updater;
#[cfg(target_os = "macos")]
mod updates;

use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager, State};

use capture::pcm_store::PcmBufferStore;
use capture::{
    coordinator::{CaptureCoordinator, CaptureStatus, SessionEvent},
    permission,
    stream::{DeviceSelection, InputDeviceDescriptor, SYSTEM_DEFAULT_ID},
};
use stt::{store::ModelStore, SttState};

// IPC commands — capture

/// Query the current microphone permission without prompting.
/// Emits a `capture:event` PermissionStatus with generation 0 (not a session).
#[tauri::command]
fn capture_query_permission(app: AppHandle, request_id: String) {
    let status = permission::query();
    let _ = app.emit(
        "capture:event",
        SessionEvent::PermissionStatus {
            generation: 0,
            request_id,
            status: status.into(),
        },
    );
}

/// Request microphone permission. Emits updated PermissionStatus.
#[tauri::command]
fn capture_request_permission(app: AppHandle, request_id: String) {
    use capture::permission::MicPermission;
    match permission::query() {
        MicPermission::NotDetermined => {
            let app2 = app.clone();
            let callback_request_id = request_id.clone();
            permission::request(move |granted| {
                use capture::coordinator::PermissionStatus;
                let status = if granted {
                    PermissionStatus::Authorized
                } else {
                    PermissionStatus::Denied
                };
                let _ = app2.emit(
                    "capture:event",
                    SessionEvent::PermissionStatus {
                        generation: 0,
                        request_id: callback_request_id.clone(),
                        status,
                    },
                );
            });
        }
        other => {
            let _ = app.emit(
                "capture:event",
                SessionEvent::PermissionStatus {
                    generation: 0,
                    request_id,
                    status: other.into(),
                },
            );
        }
    }
}

/// Start a capture session.
/// Returns the session generation as a string (e.g., `"1"`), or an error.
#[tauri::command]
fn capture_start(
    app: AppHandle,
    coordinator: State<CaptureCoordinator>,
    preferred_device_id: Option<String>,
    request_id: String,
    test_mode: bool,
) -> Result<CaptureStatus, String> {
    let selection = match preferred_device_id {
        Some(id) if id != SYSTEM_DEFAULT_ID => DeviceSelection::Id(id),
        _ => DeviceSelection::SystemDefault,
    };
    let app2 = app.clone();
    #[cfg(target_os = "macos")]
    let activity = updates::begin(&app)?;
    coordinator.start_session(request_id, selection, test_mode, move |event| {
        #[cfg(target_os = "macos")]
        if let (
            Some(lease),
            SessionEvent::CaptureStopped {
                audio: Some(audio),
                generation,
                ..
            },
        ) = (&activity, &event)
        {
            lease.handoff(&audio.id, *generation, || {
                app2.emit("capture:event", &event).is_ok()
            });
            return;
        }
        let _ = app2.emit("capture:event", event);
    })
}

/// Clean-stop any active capture session (deposit PCM + capture-stopped).
/// Distinct from `capture_cancel`, which discards audio.
#[tauri::command]
fn capture_stop(coordinator: State<CaptureCoordinator>) {
    coordinator.stop_any();
}

/// Cancel one client request, including a start whose response is pending.
#[tauri::command]
fn capture_cancel(coordinator: State<CaptureCoordinator>, request_id: String) -> bool {
    coordinator.cancel_request(&request_id)
}

/// Return the exact active request, or null when idle.
#[tauri::command]
fn capture_status(
    _webview: tauri::Webview,
    coordinator: State<CaptureCoordinator>,
) -> Option<CaptureStatus> {
    #[cfg(target_os = "macos")]
    if _webview.label() == settings_window::MAIN_LABEL {
        return updates::adopt(_webview.app_handle(), || coordinator.status());
    }
    coordinator.status()
}

/// Refresh and enumerate process-local input device descriptors.
#[tauri::command]
fn capture_list_devices(
    coordinator: State<CaptureCoordinator>,
) -> Result<Vec<InputDeviceDescriptor>, String> {
    coordinator.list_devices()
}

// Application entry

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            if updater::register(app.handle())? {
                updates::start(app.handle());
            }

            let buffers = Arc::new(PcmBufferStore::new());
            let models = ModelStore::from_app(app.handle())
                .unwrap_or_else(|_| ModelStore::new(std::env::temp_dir().join("voxloom-models")));
            let coordinator = CaptureCoordinator::with_pcm_store(Arc::clone(&buffers));
            app.manage(coordinator);
            // Off-by-default: never crash startup if app-data resolution fails.
            // Mirror ModelStore — fall back to a disposable temp root.
            let cleanup =
                cleanup::CleanupState::or_fallback(cleanup::CleanupState::from_app(app.handle()));
            app.manage(cleanup);
            let stt = SttState::new(models, buffers);
            // One-time hash of unmarked model files, off the main thread. Each
            // verdict (and an unreadable file opening again) re-lists Models.
            let handle = app.handle().clone();
            let models_changed: stt::store::ModelsChanged = Arc::new(move || {
                let _ = handle.emit("stt:models-changed", ());
            });
            stt.models
                .set_on_models_changed(Arc::clone(&models_changed));
            stt.models.spawn_verify_existing(move || models_changed());
            app.manage(stt);
            #[cfg(target_os = "macos")]
            app.set_menu(settings_window::app_menu(app.handle())?)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            #[cfg(target_os = "macos")]
            if event.id() == settings_window::UPDATES_MENU_ID {
                updates::menu(app);
                return;
            }
            if event.id() == settings_window::SETTINGS_MENU_ID {
                if let Err(error) = settings_window::open_settings_from_menu(app) {
                    eprintln!("Could not open Settings: {error}");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            app_menu::app_menu_set_locale,
            #[cfg(target_os = "macos")]
            updates::update_status,
            #[cfg(target_os = "macos")]
            updates::update_action,
            setup_permissions::setup_query_permissions,
            setup_permissions::setup_request_permission,
            setup_permissions::setup_open_permission_settings,
            setup_permissions::setup_model_readiness,
            cancel_scope::dictation_cancel_arm,
            cancel_scope::dictation_cancel_finish,
            cancel_scope::dictation_cancel_end,
            capture_cancel,
            capture_list_devices,
            capture_query_permission,
            capture_request_permission,
            capture_start,
            capture_status,
            capture_stop,
            cleanup::commands::cleanup_acquire,
            cleanup::commands::cleanup_cancel,
            cleanup::download_commands::cleanup_cancel_download,
            cleanup::download_commands::cleanup_delete_model,
            cleanup::download_commands::cleanup_download_model,
            cleanup::commands::cleanup_model_status,
            cleanup::commands::cleanup_release,
            cleanup::commands::cleanup_run,
            cleanup::prewarm::cleanup_prewarm,
            cleanup::prewarm::cleanup_prewarm_disarm,
            cleanup::commands::cleanup_session_open,
            cleanup::commands::cleanup_session_dispose,
            delivery::delivery_insert_text,
            delivery::delivery_paste_binding,
            delivery::delivery_paste_text,
            delivery::delivery_paste_target,
            delivery::delivery_snapshot_target,
            delivery::delivery_validate_target,
            dictionary::dictionary_load,
            dictionary::dictionary_save,
            history::history_load,
            history::history_save,
            hold_release::hold_release_arm,
            hold_release::hold_release_disarm,
            lone_key::commands::lone_key_arm,
            lone_key::commands::lone_key_disarm,
            lone_key::commands::lone_key_request_access,
            overlay::overlay_ensure,
            overlay::overlay_hide,
            overlay::overlay_show,
            settings::settings_load,
            settings::settings_save,
            settings_window::settings_request_onboarding,
            settings_window::settings_window_open,
            store_backup::store_backup,
            stt::stt_cancel_download,
            stt::stt_download_model,
            stt::stt_list_models,
            stt::stt_model_status,
            stt::stt_transcribe,
            stt::stt_prepare,
            stt::stt_cancel,
            stt::stt_release,
        ])
        .on_page_load(|webview, payload| {
            if payload.event() == tauri::webview::PageLoadEvent::Started {
                #[cfg(target_os = "macos")]
                updates::retire_main(webview.app_handle(), webview.label());
                if let Some(cleanup) = webview.try_state::<cleanup::CleanupState>() {
                    cleanup.retire_main(webview.label());
                }
                if let Some(stt) = webview.try_state::<SttState>() {
                    stt.parakeet.retire_main(webview.label());
                    stt.turbo.retire_main(webview.label());
                }
            }
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                #[cfg(target_os = "macos")]
                updates::retire_main(window.app_handle(), window.label());
                if let Some(cleanup) = window.try_state::<cleanup::CleanupState>() {
                    cleanup.retire_main(window.label());
                }
                if let Some(stt) = window.try_state::<SttState>() {
                    stt.parakeet.retire_main(window.label());
                    stt.turbo.retire_main(window.label());
                }
            }
            // Only closing main ends capture; closing Settings must not.
            if window.label() != settings_window::MAIN_LABEL {
                return;
            }
            if let tauri::WindowEvent::CloseRequested { .. } = event {
                #[cfg(target_os = "macos")]
                updates::disarm(window.app_handle(), true);
                cancel_scope::close();
                if let Some(stt) = window.try_state::<SttState>() {
                    stt.parakeet.retire_main(window.label());
                    stt.turbo.retire_main(window.label());
                }
                if let Some(coordinator) = window.try_state::<CaptureCoordinator>() {
                    coordinator.cancel_any();
                }
                if let Some(settings) = window
                    .app_handle()
                    .get_webview_window(settings_window::SETTINGS_LABEL)
                {
                    let _ = settings.close();
                }
            }
        });
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    let builder = builder.on_web_content_process_terminate(|webview| {
        #[cfg(target_os = "macos")]
        updates::retire_main(webview.app_handle(), webview.label());
        if let Some(cleanup) = webview.try_state::<cleanup::CleanupState>() {
            cleanup.retire_main(webview.label());
        }
        if let Some(stt) = webview.try_state::<SttState>() {
            stt.parakeet.retire_main(webview.label());
            stt.turbo.retire_main(webview.label());
        }
    });
    let app = builder
        .build(app_context())
        .expect("failed to build Voxloom");
    app.run(|_app, event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::ExitRequested { code, .. } = &event {
            updates::exit_requested(_app, *code);
        }
        if let tauri::RunEvent::Exit = event {
            close_taps();
            #[cfg(target_os = "macos")]
            updates::on_exit(_app);
        }
    });
}

/// On quit, tear down every event tap before the process goes (BUS-209):
/// the Escape tap, the lone-key tap and the hold-release key-up tap.
/// Best effort: the app is going either way. Runs on the main thread, which
/// the lone-key disarm requires.
fn close_taps() {
    cancel_scope::close();
    let _ = lone_key::commands::lone_key_disarm();
    let _ = hold_release::hold_release_disarm();
}

/// The single `generate_context!` expansion. Invoking the macro twice in one
/// crate (e.g. again in tests) emits `_EMBED_INFO_PLIST` twice and fails to
/// link on macOS with a duplicate symbol.
pub(crate) fn app_context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

#[cfg(all(test, target_os = "macos"))]
#[test]
fn main_can_process_dictation_replies_while_hidden() {
    use tauri::utils::config::BackgroundThrottlingPolicy;

    // The main webview, not the visible overlay, awaits the native transcript.
    // Allow WebKit to limit background CPU, but not suspend the reply handler.
    let context = app_context::<tauri::test::MockRuntime>();
    let main = context
        .config()
        .app
        .windows
        .iter()
        .find(|window| window.label == settings_window::MAIN_LABEL)
        .expect("configured main window");
    assert_eq!(
        main.background_throttling,
        Some(BackgroundThrottlingPolicy::Throttle)
    );
}
