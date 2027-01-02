use std::{
    env,
    io::{BufRead, BufReader},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use tauri::Url;

pub struct Server(Child);

fn resource_dir() -> Option<PathBuf> {
    if let Some(root) = env::var_os("MOONDRAW_DESKTOP_ROOT") {
        return Some(root.into());
    }
    let exe = env::current_exe().ok()?;
    let dir = exe.parent()?;
    #[cfg(target_os = "macos")]
    let resources = dir.parent()?.join("Resources");
    #[cfg(not(target_os = "macos"))]
    let resources = dir.join("resources");
    Some(resources)
}

impl Server {
    pub fn start() -> Result<(Self, Url), &'static str> {
        // A release folder is relocatable. The development launcher supplies
        // the checkout and its own Node binary, independent of the cwd.
        let root = resource_dir().ok_or("files")?;
        let entry = root.join("desktop.mjs");
        if !entry.is_file() || !root.join("MoonDraw.html").is_file() {
            return Err("files");
        }
        let bundled = root.join(if cfg!(target_os = "macos") {
            "../MacOS/node"
        } else if cfg!(windows) {
            "node.exe"
        } else {
            "node"
        });
        let node = env::var_os("MOONDRAW_NODE").unwrap_or_else(|| {
            if bundled.is_file() {
                bundled.into_os_string()
            } else {
                "node".into()
            }
        });
        let mut command = Command::new(node);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }
        let mut server = Self(
            command
                .arg(entry)
                .env("MOONDRAW_PICKER", env::current_exe().map_err(|_| "files")?)
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .spawn()
                .map_err(|_| "node")?,
        );

        // Only trust the direct child's readiness message. Never probe a
        // well-known port and open whichever service happened to answer.
        let output = server.0.stdout.take().ok_or("startup")?;
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut line = String::new();
            if BufReader::new(output).read_line(&mut line).is_ok() {
                let _ = tx.send(line);
            }
        });
        let line = rx
            .recv_timeout(Duration::from_secs(12))
            .map_err(|_| "startup")?;
        if line.trim() == "IN_USE" {
            return Err("busy");
        }
        let url = Url::parse(line.trim()).map_err(|_| "startup")?;
        if url.scheme() != "http"
            || url.host_str() != Some("127.0.0.1")
            || url.query().is_some()
            || url.fragment().is_some()
            || !url.path().ends_with('/')
            || url.path() == "/"
        {
            return Err("startup");
        }
        Ok((server, url))
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        // EOF lets pending SVG writes finish. It also reaches the
        // child if the OS terminates the GUI without delivering a close event.
        drop(self.0.stdin.take());
        let deadline = Instant::now() + Duration::from_secs(3);
        while Instant::now() < deadline {
            match self.0.try_wait() {
                Ok(Some(_)) => return,
                Ok(None) => thread::sleep(Duration::from_millis(25)),
                Err(_) => break,
            }
        }
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}
