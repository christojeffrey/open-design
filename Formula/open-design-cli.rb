class OpenDesignCli < Formula
  desc "Local design editor whose canvas and text files are the same design"
  homepage "https://github.com/christojeffrey/open-design"
  version "0.3.1"

  on_arm do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.3.1/open-design-cli-macos-arm64.tar.gz"
    sha256 "2005dbfcfa1b9a5eee2110bde4fb33aeda215a75e099aff0e29ca602a6cf5368"
  end
  on_intel do
    url "https://github.com/christojeffrey/open-design/releases/download/v0.3.1/open-design-cli-macos-x64.tar.gz"
    sha256 "200d624f0df1c1f29e2632e9c7b8733faaa93ae820cb24cae0ee0786e5d3c923"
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
