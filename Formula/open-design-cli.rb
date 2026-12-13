class OpenDesignCli < Formula
  desc "Local design editor whose canvas and text files are the same design"
  homepage "https://github.com/christojeffrey/open-design"
  version "0.3.0"

  on_arm do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.3.0/open-design-cli-macos-arm64.tar.gz"
    sha256 "9d7b8d447796d787ed8df99ef9c86403f62e4b82c57dc1fc41e75b9c5f929ba7"
  end
  on_intel do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.3.0/open-design-cli-macos-x64.tar.gz"
    sha256 "624c83b8425b41d73681f11062c1b94cb8fbeab004cca5d338357d526ed6208a"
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
