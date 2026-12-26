package com.zdm.platform.media;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.Color;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class VideoPreviewFrameTest {
  @TempDir Path directory;

  static byte[] redVideo(Path video) throws Exception {
    Process fixture = new ProcessBuilder(VideoPreviewFrame.executable().toString(),
        "-nostdin", "-v", "error", "-f", "lavfi", "-i", "color=c=red:s=64x32:r=1",
        "-frames:v", "1", "-c:v", "mpeg4", video.toString()).inheritIO().start();
    try {
      if (!fixture.waitFor(10, TimeUnit.SECONDS) || fixture.exitValue() != 0) {
        throw new IOException("Unable to create the synthetic MP4");
      }
      return Files.readAllBytes(video);
    } finally { if (fixture.isAlive()) { fixture.destroyForcibly(); } }
  }

  @Test void decodesLocalVideoWithoutExternalInstallation() throws Exception {
    Path video = directory.resolve("with spaces.mp4");
    byte[] expected = redVideo(video);
    var frame = VideoPreviewFrame.read(video);
    assertThat(frame.getWidth()).isEqualTo(64);
    assertThat(frame.getHeight()).isEqualTo(32);
    var color = new Color(frame.getRGB(32, 16));
    assertThat(color.getRed()).isGreaterThan(235);
    assertThat(color.getBlue()).isLessThan(20);
    assertThat(Files.readAllBytes(video)).isEqualTo(expected);
  }

  @Test void invalidVideoNeverProducesAnImage() throws Exception {
    Path video = Files.writeString(directory.resolve("broken.mp4"), "not a movie");
    assertThatThrownBy(() -> VideoPreviewFrame.read(video))
        .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("无法解码");
  }
}
