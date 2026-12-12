class OpenDesignCli < Formula
  desc "Local design editor whose canvas and text files are the same design"
  homepage "https://github.com/christojeffrey/open-design"
  version "0.1.1"

  on_arm do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.1.1/open-design-cli-macos-arm64.tar.gz"
    sha256 "925ff4bef5a8541b32b9930af1b19a44de16976c481dd1a1346bd26266d9de03"
  end
  on_intel do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.1.1/open-design-cli-macos-x64.tar.gz"
    sha256 "e4db6526f762904b7283b4c790344ca8dfc292fbf00cf36bbfaa713b9fc16bf3"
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
