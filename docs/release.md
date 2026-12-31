# Release

1. Merge the changes into `main`.
2. Publish a GitHub release with a new tag like `v0.3.1`:

   ```bash
   gh release create v0.3.1 --target main --generate-notes
   ```

3. Wait for the **Release** workflow. Then check that the release has the `.dmg`, `.exe`, `.zip` and `.app.tar.gz` files and `latest.json`.

The workflow `.github/workflows/release.yml` takes the version from the tag, so do not edit a version by hand.

1. It sets the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` for the build.
2. It builds and tests `open-design` and the app on Apple Silicon and Intel.
3. It calls `.github/workflows/windows.yml` for Windows x64.
4. It uploads `latest.json`, which the installed app reads to update itself.
5. It commits the new version and checksums to `Casks/open-design.rb` on `main`.

A prerelease gets the files, but no `latest.json` and no cask change.

A release needs the updater signing key in the `TAURI_SIGNING_PRIVATE_KEY` secret. Keep a copy of the key, because installed apps reject an update that another key signed.

The macOS app is ad-hoc signed. To sign and notarize it, add the `APPLE_*` secrets listed at the top of `release.yml`.
