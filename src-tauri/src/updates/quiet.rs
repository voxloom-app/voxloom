//! Deferred Quit may never ask for privileges. Tauri's macOS install can
//! escalate on PermissionDenied, even after a successful writability check.
//! Reuse its signed-version verifier, but allow only a same-volume atomic
//! swap here. No subprocess, privileged fallback, or remove-then-rename.
use flate2::read::GzDecoder;
use std::{
    ffi::CString,
    fs, io,
    os::unix::{ffi::OsStrExt, fs::PermissionsExt},
    path::{Component, Path},
};
use tauri_plugin_updater::Update;

const EXECUTABLE: &str = "Contents/MacOS/voxloom";
const PACKAGE: &str = "Voxloom.app";

pub(super) fn install(update: &Update, bytes: &[u8]) -> io::Result<()> {
    let exe = std::env::current_exe()?;
    replace(update, bytes, &exe)
}

fn replace(update: &Update, bytes: &[u8], exe: &Path) -> io::Result<()> {
    update
        .verify(bytes)
        .map_err(|_| io::ErrorKind::InvalidData)?;
    let target = exe.ancestors().nth(3).ok_or(io::ErrorKind::InvalidInput)?;
    if target.extension().is_none_or(|ext| ext != "app")
        || target.join(EXECUTABLE) != exe
        || exe.canonicalize()? != exe
        || !exe.is_file()
    {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    stage_and_swap(target, bytes, swap)
}

fn stage_and_swap(
    target: &Path,
    bytes: &[u8],
    exchange: impl FnOnce(&Path, &Path) -> io::Result<()>,
) -> io::Result<()> {
    let parent = target.parent().ok_or(io::ErrorKind::InvalidInput)?;
    let staging = tempfile::Builder::new()
        .prefix(".voxloom-")
        .permissions(fs::Permissions::from_mode(0o700))
        .tempdir_in(parent)?;
    let staged = staging.path().join(PACKAGE);
    let mut tar = tar::Archive::new(GzDecoder::new(bytes));
    for entry in tar.entries()? {
        let mut entry = entry?;
        let path = entry.path()?;
        let kind = entry.header().entry_type();
        if !(kind.is_file() || kind.is_dir())
            || !path.starts_with(PACKAGE)
            || !path.components().all(|c| matches!(c, Component::Normal(_)))
            || !entry.unpack_in(staging.path())?
        {
            return Err(io::ErrorKind::InvalidData.into());
        }
    }
    let binary = staged.join(EXECUTABLE).metadata()?;
    if !binary.is_file()
        || binary.len() == 0
        || binary.permissions().mode() & 0o111 == 0
        || !staged.join("Contents/Info.plist").is_file()
    {
        return Err(io::ErrorKind::InvalidData.into());
    }
    fs::set_permissions(&staged, fs::Permissions::from_mode(0o755))?;
    // Drop removes the staged copy on failure, the displaced copy on success.
    exchange(&staged, target)
}

fn swap(staged: &Path, target: &Path) -> io::Result<()> {
    let from = CString::new(staged.as_os_str().as_bytes())?;
    let to = CString::new(target.as_os_str().as_bytes())?;
    // SAFETY: both NUL-terminated paths remain alive throughout the call.
    if unsafe { libc::renamex_np(from.as_ptr(), to.as_ptr(), libc::RENAME_SWAP) } == 0 {
        Ok(())
    } else {
        Err(io::Error::last_os_error())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::{write::GzEncoder, Compression};

    fn archive(root: &str) -> Vec<u8> {
        let mut tar = tar::Builder::new(GzEncoder::new(Vec::new(), Compression::fast()));
        for name in [EXECUTABLE, "Contents/Info.plist"] {
            let mut header = tar::Header::new_gnu();
            header.set_mode(0o755);
            header.set_size(3);
            header.set_cksum();
            tar.append_data(&mut header, format!("{root}/{name}"), &b"new"[..])
                .unwrap();
        }
        tar.into_inner().unwrap().finish().unwrap()
    }

    #[test]
    fn permission_denial_never_retries_or_displaces_the_original() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join(PACKAGE);
        fs::create_dir(&target).unwrap();
        fs::write(target.join("old"), "old").unwrap();
        let blocked = stage_and_swap(&target, &archive(PACKAGE), |staged, original| {
            assert_eq!(original, target);
            assert_eq!(
                staged.parent().unwrap().metadata()?.permissions().mode() & 0o077,
                0
            );
            assert_eq!(fs::read(staged.join(EXECUTABLE))?, b"new");
            Err(io::ErrorKind::PermissionDenied.into())
        });
        assert_eq!(blocked.unwrap_err().kind(), io::ErrorKind::PermissionDenied);
        for bad in [archive("Other.app"), vec![0]] {
            assert!(stage_and_swap(&target, &bad, |_, _| panic!("unexpected swap")).is_err());
        }
        assert_eq!(fs::read(target.join("old")).unwrap(), b"old");
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn atomic_exchange_keeps_the_target_name_and_deletes_only_the_displaced_copy() {
        let dir = tempfile::tempdir().unwrap();
        let target = dir.path().join("Renamed.app");
        fs::create_dir(&target).unwrap();
        fs::write(target.join("old"), "old").unwrap();
        stage_and_swap(&target, &archive(PACKAGE), swap).unwrap();
        assert_eq!(fs::read(target.join(EXECUTABLE)).unwrap(), b"new");
        assert!(!target.join("old").exists());
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}
