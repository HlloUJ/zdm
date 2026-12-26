package com.zdm.platform.media;

import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import javax.imageio.ImageIO;

/** Read a single local video frame in a bounded, separate process. */
final class VideoPreviewFrame {
  private static Path executable;

  private VideoPreviewFrame() {}

  static synchronized Path executable() throws IOException {
    if (executable != null && Files.isExecutable(executable)) { return executable; }
    String arch = System.getProperty("os.arch");
    String resource = "/ws/schild/jave/nativebin/ffmpeg-" + arch;
    try (var binary = VideoPreviewFrame.class.getResourceAsStream(resource)) {
      if (binary == null) { throw new IOException("Missing video decoder for " + arch); }
      Path dir = Files.createTempDirectory("zdm-video-");
      dir.toFile().deleteOnExit();
      Path file = dir.resolve("ffmpeg");
      file.toFile().deleteOnExit();
      Files.copy(binary, file);
      Files.setPosixFilePermissions(file, PosixFilePermissions.fromString("r-x------"));
      executable = file;
      return file;
    }
  }

  static BufferedImage read(Path video) {
    String format = video.toString().toLowerCase(Locale.ROOT).endsWith(".webm") ? "matroska" : "mov";
    try {
      Path frame = Files.createTempFile("zdm-history-", ".png");
      try {
        var command = new ProcessBuilder(
            executable().toString(),
            "-nostdin", "-v", "error", "-max_alloc", "67108864", "-max_pixels", "33554432",
            "-protocol_whitelist", "file", "-f", format, "-threads", "1", "-i", video.toString(),
            "-map", "0:V:0", "-an", "-sn", "-dn", "-frames:v", "1", "-filter_threads", "1",
            "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease",
            "-c:v", "png", "-threads", "1", "-f", "image2pipe", "pipe:1");
        command.environment().clear();
        Process process = command.redirectOutput(frame.toFile()).redirectError(ProcessBuilder.Redirect.DISCARD).start();
        try {
          if (!process.waitFor(10, TimeUnit.SECONDS)) {
            throw new IllegalStateException("视频截帧超时，原文件继续保护");
          }
          if (process.exitValue() == 0 && Files.size(frame) > 0) {
            BufferedImage image = ImageIO.read(frame.toFile());
            if (image != null) { return image; }
          }
          throw new IllegalArgumentException("无法解码视频画面，原文件继续保护");
        } finally {
          if (process.isAlive()) { process.destroyForcibly(); }
        }
      } finally {
        Files.deleteIfExists(frame);
      }
    } catch (InterruptedException ex) {
      Thread.currentThread().interrupt();
      throw new IllegalStateException("视频截帧中断，原文件继续保护", ex);
    } catch (IOException ex) {
      throw new IllegalStateException("视频截帧工具不可用，原文件继续保护", ex);
    }
  }
}
