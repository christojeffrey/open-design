class OpenDesignCli < Formula
  desc "Local design editor whose canvas and text files are the same design"
  homepage "https://github.com/christojeffrey/open-design"
  version "0.1.0"

  on_arm do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.1.0/open-design-cli-macos-arm64.tar.gz"
    sha256 "b76db8b52914c767d3d9ece3b76a56a1c786ce00983f2dc003cc01124373cf2a"
  end
  on_intel do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.1.0/open-design-cli-macos-x64.tar.gz"
    sha256 "868c1c00b8f4f1113928d473ce89a7e32464a1572f9892aedfa9fdce2fed4f21"
  end

  depends_on :macos

  def install
    bin.install "open-design"
    bin.install_symlink "open-design" => "opd"
  end

  def caveats
    <<~EOS
      open-design render takes PNGs with Google Chrome. Install it, or set OPEN_DESIGN_BROWSER to a Chromium executable.
    EOS
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/opd --version").strip
    (testpath/"home.design.jsx").write <<~JSX
      <Frame id="home" name="Home" x={0} y={0} w={400} h={300}>
      	<div class="p-4">Hello</div>
      </Frame>
    JSX
    assert_match "0 errors", shell_output("#{bin}/open-design check #{testpath}")
  end
end
