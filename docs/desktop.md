# MoonDraw for desktop

[Download the latest release](https://github.com/hazlema/moondraw/releases/latest) and extract the entire archive. Keep the executable and its resources together. Node.js is included. You can draw, save and export offline without an account.

| Platform | Archive ends in | How to start |
| --- | --- | --- |
| Linux x64 | `linux-x64.tar.xz` | Run `./MoonDraw` in the extracted folder. Requires GTK 3 and a recent WebKitGTK 4.1. |
| Windows x64 | `windows-x64.zip` | Open **MoonDraw.exe**. If needed, install or repair the [Microsoft Edge WebView2 Evergreen Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). |
| Intel Mac | `macos-x64.zip` | Open **MoonDraw.app** on macOS 13.5 or later. |

The Windows app is unsigned. The Mac app has an ad hoc signature and has not been notarized. Either operating system may warn you or block launch.

Each archive has a matching `.sha256` file. To verify your download, put both files in the same folder. Run `sha256sum -c <checksum-file>` on Linux or `shasum -a 256 -c <checksum-file>` on Mac, replacing the placeholder with the checksum filename. In Windows PowerShell, compare the result of `Get-FileHash <archive> -Algorithm SHA256` with the text file.

## Try the example

The first launch opens **Starling**. Expand the spacecraft in Layers and select **Cockpit window**. Try [the cracked-window edit](../README.md#try-the-cockpit-edit-offline) using **Copy & paste**. You can preview, apply and undo it without a model or a network connection.

Both example files are in `resources/examples/` next to the executable. On Mac, choose **Show Package Contents** on **MoonDraw.app** and open `Contents/Resources/examples/`. You can also [download the sample reply](https://github.com/hazlema/moondraw/raw/refs/heads/main/examples/Cracked-window.svg).

## Save and export

- **Ctrl+S** or **Cmd+S** opens a file picker on the first save of each page. Save again to update that file. **File → Save as…** chooses a different one. After a restart, the first save asks again.
- **Export** writes a separate SVG or PNG to your Downloads folder. A repeat export gets a numbered name. You can export the selection alone or the whole page.
- MoonDraw tries to restore your pages and settings from local storage. Save each drawing you want to keep as an SVG, especially before updating. Large drafts can exceed the storage limit. Undo history and pending agent replies last only for the session.

## Connect an agent

Sign in to an optional [supported command-line tool](../README.md#agent-settings-and-installed-clis) in a terminal. Launch MoonDraw and open the gear in the header. Select the provider, then choose **Save settings**. Only submitting a connected request runs the tool. Your provider receives the prompt and relevant artwork and may charge for the request.

If a file manager starts MoonDraw without your shell's search path, launch it from the terminal or set the executable override listed in the guide. On Windows, point the override to a native `.exe`. You can always use **Copy & paste**.

The desktop window starts a loopback server and closes it on exit. It uses port **4322** and a new private URL on each launch. The browser server uses **4321**, so both can run together. If the desktop port is busy, close the other instance or set `MOONDRAW_DESKTOP_PORT` to a free port. Keep the port stable to reuse your local drafts and preferences.

## Updates and privacy

Open **Help → Check for updates…** and choose **Check now**. Use **Copy link** to visit the release page in your browser. Download and extract a new copy to update the app.

**Check on startup once a day** is off by default. Enabling it checks the latest version file on GitHub once per UTC day. Manual checks use GitHub's releases API. GitHub receives ordinary connection information including your IP address. Neither check sends artwork, prompts or a device ID. The single HTML file and browser server do not check for updates.

Run `npm run usage` in the repository to read GitHub's public download counts. **Checks** counts downloads of `moondraw-version.json` while each release was the latest. The platform columns count archive downloads. Both can include repeat visits, verification downloads and bots. The report itself only reads metadata.

## Build from source

Use Node.js 24, stable Rust and the [Tauri build prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS. From the repository root, run the following commands.

```sh
npm ci
npm run desktop
```

For a local folder and archive, use `npm run desktop:build`. This uses your Node executable and its license. Set `MOONDRAW_NODE_LICENSE` if the license is outside the Node installation, or use `npm run desktop:build -- --system-node` to rely on Node on your PATH.

For a versioned archive, run the pair for your platform. Linux needs `tar`, `xz-utils` and `binutils`. Windows builds use the MSVC toolchain. Intel Mac builds need Xcode and the `x86_64-apple-darwin` Rust target.

```sh
npm run release -- linux-x64
npm run test:release -- linux-x64

npm run release -- windows-x64
npm run test:release -- windows-x64

npm run release -- macos-x64
npm run test:release -- macos-x64
```

The packager verifies the [pinned Node distribution](../tools/release-runtime.mjs) for the target, caches it in `dist/.node/` and writes the archive and checksum to `dist/releases/`. A Linux host can also cross-build Windows with the `x86_64-pc-windows-gnu` Rust target, MinGW-w64, zip and unzip. Keep the resulting `WebView2Loader.dll` beside the executable.

## Release checklist

1. Match the version in `package.json`, `package-lock.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`. Refresh `src-tauri/Cargo.lock` with Cargo and rebuild the tracked `MoonDraw.html`. About uses the package version.
2. Run `npm test`, `npm run test:desktop` and the appropriate release checks above. With a neighboring Mooncut checkout, also run `npm run test:mooncut`.
3. The [Desktop release workflow](../.github/workflows/desktop-release.yml) builds on Linux, Windows and Intel macOS. Manual runs and pushes to `standalone` produce test artifacts. A matching version tag such as `v0.1.0` creates a draft after all three builds pass.
4. Download the draft assets, verify the three SHA-256 files and check the version manifest. To test downloads in a separate folder, run `npm run test:release -- linux-x64 <folder>` and repeat for Windows and Mac. On the matching OS this also runs the extracted server. Test saving and exporting in the desktop window.
5. Add release notes and download links, publish the draft, then verify the final public downloads against the tested copies.
