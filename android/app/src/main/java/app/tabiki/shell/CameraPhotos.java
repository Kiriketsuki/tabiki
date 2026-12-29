package app.tabiki.shell;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;

/** Capacitor makes one JPEG in the Pictures folder of this app before it opens the camera. */
final class CameraPhotos {
    static void clear(File pictures) throws IOException {
        if (pictures == null || Files.isSymbolicLink(pictures.toPath())) {
            throw new IOException("The camera folder does not open.");
        }
        try (var files = Files.newDirectoryStream(pictures.toPath())) {
            for (Path file : files) {
                // SimpleDateFormat can use the digits of the phone language.
                String name = file.getFileName().toString();
                if (name.matches("JPEG_\\p{Nd}{8}_\\p{Nd}{6}_[0-9]+\\.jpg")
                        && Files.isRegularFile(file, LinkOption.NOFOLLOW_LINKS)) {
                    Files.deleteIfExists(file);
                }
            }
        }
    }
}
