//! Use bounded HTTPS reads for both untrusted inputs. Tauri still selects the
//! native offer, verifies the signed version and re-verifies at installation.
use crate::updater::{MAX_ARCHIVE, MAX_MANIFEST};
use std::{
    io::{self, Read},
    time::Duration,
};
use tauri::{AppHandle, Runtime};
use tauri_plugin_updater::Update;

const FEED: &str = "https://voxloom.app/updates/latest.json";

fn get(url: &str, seconds: u64, redirects: u32) -> Result<ureq::Response, ()> {
    let response = ureq::AgentBuilder::new()
        .https_only(true)
        .redirects(redirects)
        .timeout_connect(Duration::from_secs(10))
        .timeout(Duration::from_secs(seconds))
        .build()
        .get(url)
        .set("Accept-Encoding", "identity")
        .call()
        .map_err(|_| ())?;
    if response.status() != 200 {
        return Err(());
    }
    Ok(response)
}

fn read(
    mut input: impl Read,
    total: Option<usize>,
    max: usize,
    mut progress: impl FnMut(u8),
) -> io::Result<Vec<u8>> {
    if total.is_some_and(|n| n == 0 || n > max) {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut data = Vec::new();
    let mut block = [0; 32 * 1024];
    let mut last = 0;
    loop {
        let n = input.read(&mut block)?;
        if n == 0 {
            break;
        }
        if data.len() + n > total.unwrap_or(max) {
            return Err(io::ErrorKind::InvalidData.into());
        }
        data.extend_from_slice(&block[..n]);
        if let Some(length) = total {
            // Reserve completion for a verified package, not the last chunk.
            let percent = (data.len() * 100 / length).min(99) as u8;
            if percent != last {
                progress(percent);
                last = percent;
            }
        }
    }
    if data.is_empty() || total.is_some_and(|n| n != data.len()) {
        return Err(io::ErrorKind::UnexpectedEof.into());
    }
    Ok(data)
}

pub(super) fn check<R: Runtime>(app: &AppHandle<R>) -> Result<Option<Update>, ()> {
    let response = get(FEED, 20, 0)?;
    let bytes = read(response.into_reader(), None, MAX_MANIFEST, |_| {}).map_err(|_| ())?;
    let manifest = serde_json::from_slice(&bytes).map_err(|_| ())?;
    crate::updater::restore(app, manifest)
}

pub(super) fn download(update: &Update, progress: impl FnMut(u8)) -> Result<Vec<u8>, ()> {
    let response = get(update.download_url.as_str(), 900, 5)?;
    let total = response
        .header("Content-Length")
        .map(str::parse)
        .transpose()
        .map_err(|_| ())?;
    let bytes = read(response.into_reader(), total, MAX_ARCHIVE, progress).map_err(|_| ())?;
    update.verify(&bytes).map_err(|_| ())?;
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_unbounded_or_incomplete_reads_and_no_premature_completion() {
        for (length, limit) in [(Some(12), 12), (None, 3), (Some(3), 5), (Some(0), 5)] {
            assert!(read(&b"abcd"[..], length, limit, |_| {}).is_err());
        }
        let mut seen = Vec::new();
        assert_eq!(
            read(&b"abcd"[..], Some(4), 4, |n| seen.push(n)).unwrap(),
            b"abcd"
        );
        assert_eq!(seen, vec![99]);
        assert_eq!(read(&b"abcd"[..], None, 4, |_| panic!()).unwrap(), b"abcd");
    }

    #[test]
    fn matches_the_release_feed() {
        let overlay: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.updater.conf.json")).unwrap();
        assert_eq!(
            overlay["plugins"]["updater"]["endpoints"],
            serde_json::json!([FEED])
        );
    }
}
