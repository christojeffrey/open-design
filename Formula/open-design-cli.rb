class OpenDesignCli < Formula
  desc "Local design editor whose canvas and text files are the same design"
  homepage "https://github.com/christojeffrey/open-design"
  version "0.2.0"

  on_arm do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.2.0/open-design-cli-macos-arm64.tar.gz"
    sha256 "a8b881aea55bbb593330b8ccf0b532dbc70a1473021d597e15ea4802d5103cbe"
  end
  on_intel do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.2.0/open-design-cli-macos-x64.tar.gz"
    sha256 "0a56165902bafb2b79cfb89656ca9f5c5200e560cf6be70d65403b74622b8f6c"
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
      	<div class="p-4">Hello</div>
      </Frame>
    JSX
    assert_match "0 errors", shell_output("#{bin}/open-design check #{testpath}")
  end
end
