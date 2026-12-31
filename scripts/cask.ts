/**
 * Writes the Homebrew cask for a release: bun scripts/cask.ts <version> <arm64 dmg sha256> <x64 dmg sha256>
 *
 * The cask is Casks/open-design.rb, so this repository is its own tap:
 *   brew tap christojeffrey/open-design https://github.com/christojeffrey/open-design
 *   brew install --cask christojeffrey/open-design/open-design
 * It installs the app, and links the command open-design to the executable inside the app. Use the full name,
 * because Homebrew has an unrelated cask named open-design.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const REPOSITORY = "https://github.com/christojeffrey/open-design";
const [version, arm64Sha, x64Sha] = process.argv.slice(2);
if (!version || !arm64Sha || !x64Sha) {
	console.error("usage: bun scripts/cask.ts <version> <arm64 dmg sha256> <x64 dmg sha256>");
	process.exit(2);
}

const cask = `cask "open-design" do
  arch arm: "arm64", intel: "x64"

  version "${version}"
  sha256 arm:   "${arm64Sha}",
         intel: "${x64Sha}"

  url "${REPOSITORY}/releases/download/v#{version}/open-design-macos-#{arch}.dmg"
  name "open-design"
  desc "Local design editor whose canvas and text files are the same design"
  homepage "${REPOSITORY}"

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
`;
mkdirSync("Casks", { recursive: true });
writeFileSync("Casks/open-design.rb", cask);
console.log("Casks/open-design.rb");
