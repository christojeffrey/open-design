cask "open-design" do
  arch arm: "arm64", intel: "x64"

  version "0.3.1"
  sha256 arm:   "8ed4e5e7bddf6765d9e75a1318a2f8de28224ff772181d95d3ab73da1776121f",
         intel: "13d6217e4d4ebee410c4d7be8c1bb9537d2465ca1fd9be54660efa232240f2e2"

  url "https://github.com/christojeffrey/open-design/releases/download/v#{version}/open-design-macos-#{arch}.dmg"
  name "open-design"
  desc "Local design editor whose canvas and text files are the same design"
  homepage "https://github.com/christojeffrey/open-design"

  auto_updates true
  depends_on :macos

  app "open-design.app"
  binary "#{appdir}/open-design.app/Contents/MacOS/open-design-cli", target: "open-design"

  zap trash: [
    "~/Library/Application Support/com.christojeffrey.open-design",
    "~/Library/Caches/com.christojeffrey.open-design",
  ]

  caveats <<~EOS
    macOS blocks the first launch, because the app is not notarized. To allow it, click Open Anyway in
    System Settings → Privacy & Security, or run:
      xattr -dr com.apple.quarantine "#{appdir}/open-design.app"

    open-design render takes PNGs with Google Chrome. Install it, or pass --browser with the path of a Chromium executable.
  EOS
end
