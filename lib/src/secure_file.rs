//! Files that hold a recovery phrase.
//!
//! The PDF and JSON exports carry the mnemonic in clear text. They are
//! created here, so that:
//! - an existing file is never overwritten, and a symbolic link planted under
//!   the name is not followed (create_new is O_CREAT | O_EXCL, which fails on
//!   any existing name, a link included);
//! - on Unix only the owner can read or write the file (mode 0600). The umask
//!   can only take bits away from that.
//!
//! On Windows the file gets the access rules of the folder it is created in,
//! so that folder is what keeps other accounts out.

use std::fs::{File, OpenOptions};
use std::io;
use std::path::Path;

/// Creates `path` for writing, or fails if anything already has that name.
pub fn create_secret_file<P: AsRef<Path>>(path: P) -> io::Result<File> {
    let path = path.as_ref();
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options.open(path).map_err(|error| {
        if error.kind() == io::ErrorKind::AlreadyExists {
            io::Error::new(
                io::ErrorKind::AlreadyExists,
                format!("{} already exists; it was not overwritten", path.display()),
            )
        } else {
            error
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::path::PathBuf;

    /// A name in the temporary directory that no other test uses.
    fn scratch(name: &str) -> PathBuf {
        let path = std::env::temp_dir().join(format!("paperwallet-{}-{}", std::process::id(), name));
        let _ = std::fs::remove_file(&path);
        path
    }

    #[test]
    fn creates_a_new_file() {
        let path = scratch("new");
        let mut file = create_secret_file(&path).unwrap();
        file.write_all(b"words").unwrap();
        drop(file);
        assert_eq!(std::fs::read(&path).unwrap(), b"words");
        std::fs::remove_file(&path).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn only_the_owner_can_read_it() {
        use std::os::unix::fs::PermissionsExt;
        let path = scratch("mode");
        drop(create_secret_file(&path).unwrap());
        let mode = std::fs::metadata(&path).unwrap().permissions().mode() & 0o777;
        std::fs::remove_file(&path).unwrap();
        assert_eq!(mode, 0o600);
    }

    #[test]
    fn never_overwrites_a_file() {
        let path = scratch("existing");
        std::fs::write(&path, b"keep").unwrap();
        let error = create_secret_file(&path).unwrap_err();
        let kept = std::fs::read(&path).unwrap();
        std::fs::remove_file(&path).unwrap();
        assert_eq!(error.kind(), io::ErrorKind::AlreadyExists);
        assert_eq!(kept, b"keep");
    }

    #[cfg(unix)]
    #[test]
    fn does_not_write_through_a_symbolic_link() {
        let link = scratch("link");
        let target = scratch("link-target");
        std::os::unix::fs::symlink(&target, &link).unwrap();
        let result = create_secret_file(&link);
        let target_made = target.exists();
        std::fs::remove_file(&link).unwrap();
        assert!(result.is_err());
        assert!(!target_made, "the file was created where the link points");
    }
}
