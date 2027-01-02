//! Use the same lock for work admission and claiming an install. The capture
//! callback owns a lease until the worker exits. Before emitting stopped audio
//! we extend that lease to the renderer's matching final stt_release, not just
//! to the end of transcription: cleanup, paste and clipboard restoration follow.
use super::{notify, Center, Phase, State};
use tauri::{AppHandle, Manager, Runtime};

pub(crate) struct Activity<R: Runtime>(AppHandle<R>, u64);

fn change<R: Runtime>(
    app: &AppHandle<R>,
    edit: impl FnOnce(&mut State) -> Result<(), String>,
) -> Result<(), String> {
    let Some(center) = app.try_state::<Center>() else {
        return Ok(());
    };
    let mut state = center.lock();
    let before = (state.busy(), state.phase);
    edit(&mut state)?;
    if before != (state.busy(), state.phase) {
        state.revision += 1;
        drop(state);
        notify(app);
    }
    Ok(())
}

pub(crate) fn begin<R: Runtime>(app: &AppHandle<R>) -> Result<Option<Activity<R>>, String> {
    if app.try_state::<Center>().is_none() {
        return Ok(None);
    }
    let mut renderer = 0;
    change(app, |state| {
        if state.phase == Phase::Installing {
            return Err("Update installation in progress".into());
        }
        renderer = state.renderer;
        state.workers += 1;
        Ok(())
    })?;
    Ok(Some(Activity(app.clone(), renderer)))
}

impl<R: Runtime> Activity<R> {
    pub(crate) fn handoff(&self, id: &str, generation: u64, emit: impl FnOnce() -> bool) {
        let mut owned = false;
        let _ = change(&self.0, |state| {
            if self.1 == state.renderer || state.adopted_capture == Some(generation) {
                state.buffers.insert(id.to_string(), state.renderer);
                owned = true;
            }
            Ok(())
        });
        // The capture worker remains busy through emission. Don't hold the
        // controller lock while calling into a webview. A failed broadcast
        // may already have reached main; never release an already-taken PCM.
        let sent = emit();
        if (!owned || !sent) && discard(&self.0, id) {
            finish(&self.0, id);
        }
    }
}

fn discard<R: Runtime>(app: &AppHandle<R>, id: &str) -> bool {
    app.try_state::<crate::SttState>()
        .is_none_or(|stt| stt.buffers.discard(id))
}

// Main subscribes before querying status. Serialize adoption of an active
// recording with its terminal handoff when a replacement page takes over.
pub(crate) fn adopt<R: Runtime>(
    app: &AppHandle<R>,
    status: impl FnOnce() -> Option<crate::CaptureStatus>,
) -> Option<crate::CaptureStatus> {
    let Some(center) = app.try_state::<Center>() else {
        return status();
    };
    let mut state = center.lock();
    let current = status();
    if let Some(capture) = &current {
        state.adopted_capture = Some(capture.generation);
    }
    current
}

pub(crate) fn retire_main<R: Runtime>(app: &AppHandle<R>, label: &str) {
    if label != crate::settings_window::MAIN_LABEL {
        return;
    }
    let mut abandoned = Vec::new();
    let _ = change(app, |state| {
        let owner = state.renderer;
        state.renderer += 1;
        state.adopted_capture = None;
        if state.phase == Phase::Later && state.busy() {
            state.phase = Phase::Ready;
        }
        // Native work (including clipboard restoration) owns independent
        // guards. Only retire this lost page's pending acknowledgements.
        state.buffers.retain(|id, generation| {
            if *generation != owner {
                return true;
            }
            abandoned.push(id.clone());
            false
        });
        Ok(())
    });
    for id in abandoned {
        discard(app, &id);
    }
}

impl<R: Runtime> Drop for Activity<R> {
    fn drop(&mut self) {
        let _ = change(&self.0, |state| {
            state.workers -= 1;
            Ok(())
        });
    }
}

pub(crate) fn finish<R: Runtime>(app: &AppHandle<R>, id: &str) {
    let _ = change(app, |state| {
        state.buffers.remove(id);
        Ok(())
    });
}
