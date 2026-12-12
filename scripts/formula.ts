/**
 * Writes the Homebrew formula for a release: bun scripts/formula.ts <version> <arm64 sha256> <x64 sha256>
 *
 * The formula is Formula/jeff-design.rb, so this repository is its own tap:
 *   brew tap christojeffrey/jeff-design https://github.com/christojeffrey/jeff-design
 *   brew install jeff-design
 * It is not named jd, because homebrew-core has an unrelated jd.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const REPOSITORY = "https://github.com/christojeffrey/jeff-design";
const [version, arm64Sha, x64Sha] = process.argv.slice(2);
if (!version || !arm64Sha || !x64Sha) {
	console.error("usage: bun scripts/formula.ts <version> <arm64 sha256> <x64 sha256>");
	process.exit(2);
}
const download = (arch: string) => `${REPOSITORY}/releases/download/v${version}/jd-macos-${arch}.tar.gz`;

const formula = `class JeffDesign < Formula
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

  conflicts_with "jd", because: "both install a \`jd\` binary"

  def install
    bin.install "jd"
  end

  def caveats
    <<~EOS
      jd render takes PNGs with Google Chrome. Install it, or set JD_BROWSER to a Chromium executable.
    EOS
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/jd --version").strip
    (testpath/"home.design.jsx").write <<~JSX
      <Frame id="home" name="Home" x={0} y={0} w={400} h={300}>
      \t<div class="p-4">Hello</div>
      </Frame>
    JSX
    assert_match "0 errors", shell_output("#{bin}/jd check #{testpath}")
  end
end
`;
mkdirSync("Formula", { recursive: true });
writeFileSync("Formula/jeff-design.rb", formula);
console.log("Formula/jeff-design.rb");
