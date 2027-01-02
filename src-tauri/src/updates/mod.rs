//! Native update controller. Only the explicitly opted-in app starts it.
//! Renderers can choose actions on the offered version, never URLs or bytes.
mod activity;
mod preferences;
mod quiet;
mod state;
#[cfg(test)]
mod tests;
mod transfer;

pub(crate) use activity::{adopt, begin, finish, retire_main};
use preferences::Preferences;
use state::{Job, Phase, State, View};
use std::{
    sync::{Mutex, MutexGuard},
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, Runtime};

pub(crate) struct Center(Mutex<State>);
impl Center {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

fn timestamp() -> Result<u64, ()> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .map_err(|_| ())
}

fn notify<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.emit("voxloom-update-changed", ());
}

pub(crate) fn start<R: Runtime>(app: &AppHandle<R>) {
    let Ok(dir) = app.path().app_data_dir() else {
        return;
    };
    let Ok(preferences) = Preferences::open(dir) else {
        return;
    };
    if !app.manage(Center(Mutex::new(State::new(preferences)))) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        let _ = dispatch(&app, |state| state.check(false, timestamp()?));
        std::thread::sleep(Duration::from_secs(60));
    });
}

#[tauri::command]
pub(crate) fn update_status<R: Runtime>(app: AppHandle<R>) -> Option<View> {
    app.try_state::<Center>().map(|center| center.lock().view())
}

#[tauri::command]
pub(crate) fn update_action<R: Runtime>(
    app: AppHandle<R>,
    action: String,
    version: Option<String>,
) -> Result<View, &'static str> {
    dispatch(&app, |state| {
        state.action(&action, version.as_deref(), timestamp()?)
    })
    .map_err(|_| "Update action unavailable")
}

pub(crate) fn menu<R: Runtime>(app: &AppHandle<R>) {
    use crate::settings_window::{MAIN_LABEL, SETTINGS_OPEN_EVENT};
    if update_status(app.clone()).is_none_or(|view| view.busy) {
        return;
    }
    if let Some(main) = app.get_webview_window(MAIN_LABEL) {
        let _ = main.unminimize();
        let _ = main.show();
        let _ = main.set_focus();
        let _ = main.emit_to(MAIN_LABEL, SETTINGS_OPEN_EVENT, "updates");
        let _ = dispatch(app, |state| state.check(true, timestamp()?));
    }
}

fn publish<R: Runtime>(app: &AppHandle<R>, change: impl FnOnce(&mut State)) {
    let center = app.state::<Center>();
    let mut state = center.lock();
    change(&mut state);
    state.revision += 1;
    drop(state);
    notify(app);
}

fn dispatch<R: Runtime>(
    app: &AppHandle<R>,
    transition: impl FnOnce(&mut State) -> Result<Job, ()>,
) -> Result<View, ()> {
    let center = app.try_state::<Center>().ok_or(())?;
    let mut state = center.lock();
    let job = transition(&mut state)?;
    state.revision += 1;
    let view = state.view();
    drop(state);
    notify(app);
    let handle = app.clone();
    match job {
        Job::None => (),
        Job::Check => {
            tauri::async_runtime::spawn_blocking(move || {
                let result = transfer::check(&handle);
                publish(&handle, |s| s.checked(result));
            });
        }
        Job::Download(update) => {
            tauri::async_runtime::spawn_blocking(move || {
                let result = transfer::download(&update, |percent| {
                    publish(&handle, |s| s.progress(percent))
                });
                publish(&handle, |s| s.downloaded(result));
            });
        }
        Job::Install(update, bytes) => {
            // Only an explicit, version-bound Restart now reaches this branch.
            // Serialize bundle replacement with macOS quit on the main thread.
            if update.install(bytes).is_ok() {
                app.request_restart();
            } else {
                publish(app, |s| s.phase = Phase::InstallFailed);
                return Err(());
            }
        }
    }
    Ok(view)
}

// Closing main cancels capture in the existing lifecycle. Don't mistake that
// cancellation for a natural end of dictation if the last window then exits.
pub(crate) fn disarm<R: Runtime>(app: &AppHandle<R>, only_if_busy: bool) {
    let Some(center) = app.try_state::<Center>() else {
        return;
    };
    let mut state = center.lock();
    if state.phase == Phase::Later && (!only_if_busy || state.busy()) {
        state.phase = Phase::Ready;
        state.revision += 1;
        drop(state);
        notify(app);
    }
}

// Wry sends None when the last window is destroyed. That can end the
// process but is not a request to quit. Only an explicit clean exit may
// keep a deferred update armed, and never if dictation is still busy.
pub(crate) fn exit_requested<R: Runtime>(app: &AppHandle<R>, code: Option<i32>) {
    disarm(app, code == Some(0));
}

// A direct AppKit Quit can reach Exit without ExitRequested. Do not act on
// window close, visibility, a vetoable request, or a restart from another path.
pub(crate) fn on_exit<R: Runtime>(app: &AppHandle<R>) {
    let Some(center) = app.try_state::<Center>() else {
        return;
    };
    let job = center.lock().on_exit();
    if let Ok(Job::Install(update, bytes)) = job {
        // Synchronous: the event loop is already exiting. Never relaunch here.
        if quiet::install(&update, &bytes).is_err() {
            eprintln!("Could not install the deferred Voxloom update");
        }
    }
}
