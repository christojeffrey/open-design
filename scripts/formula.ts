/**
 * Writes the Homebrew formula for a release: bun scripts/formula.ts <version> <arm64 sha256> <x64 sha256>
 *
 * The formula is Formula/open-design-cli.rb, so this repository is its own tap:
 *   brew tap christojeffrey/open-design https://github.com/christojeffrey/open-design
 *   brew install christojeffrey/open-design/open-design-cli
 * It installs the commands open-design and opd. The formula is not named open-design, because Homebrew has an unrelated
 * cask with that name.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const REPOSITORY = "https://github.com/christojeffrey/open-design";
const [version, arm64Sha, x64Sha] = process.argv.slice(2);
if (!version || !arm64Sha || !x64Sha) {
	console.error("usage: bun scripts/formula.ts <version> <arm64 sha256> <x64 sha256>");
	process.exit(2);
}
const download = (arch: string) => `${REPOSITORY}/releases/download/v${version}/open-design-cli-macos-${arch}.tar.gz`;

const formula = `class OpenDesignCli < Formula
  desc "Local design editor whose canvas and text files are the same design"
  homepage "${REPOSITORY}"
  version "${version}"

  on_arm do
    url "${download("arm64")}"
    sha256 "${arm64Sha}"
  end
  on_intel do
    url "${download("x64")}"
    sha256 "${x64Sha}"
  end

  depends_on :macos

  def install
    bin.install "open-design"
    bin.install_symlink "open-design" => "opd"
  end

  def caveats
    <<~EOS
      open-design render takes PNGs with Google Chrome. Install it, or pass --browser with the path of a Chromium executable.
    EOS
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/opd --version").strip
    (testpath/"home.design.jsx").write <<~JSX
      <Frame id="home" name="Home" x={0} y={0} w={400} h={300}>
      \t<div class="p-4">Hello</div>
      </Frame>
    JSX
    assert_match "0 errors", shell_output("#{bin}/open-design check #{testpath}")
  end
end
`;
mkdirSync("Formula", { recursive: true });
writeFileSync("Formula/open-design-cli.rb", formula);
console.log("Formula/open-design-cli.rb");
