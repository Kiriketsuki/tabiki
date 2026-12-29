package app.tabiki.shell;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Check the document after close. A provider can accept all writes and still lose bytes. */
final class ExportCopy {
    interface Source {
        InputStream open() throws IOException;
    }

    interface Document {
        OutputStream open() throws IOException;
        long size() throws IOException;
        InputStream read() throws IOException;
        boolean delete();
    }

    static final class LeftBehind extends IOException {}
    static final class NeedsNewName extends IOException {}

    private static long count(InputStream input, OutputStream output) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        long total = 0;
        int n;
        while ((n = input.read(buffer)) != -1) {
            if (output != null) output.write(buffer, 0, n);
            total += n;
        }
        return total;
    }

    private static long sizeOf(Document document) throws IOException {
        long size = document.size();
        if (size >= 0) return size;
        try (InputStream input = document.read()) {
            return count(input, null);
        }
    }

    /** Some folders return an old document. Never open it for writing or remove it. */
    private static boolean isEmpty(Document document) {
        try {
            if (document.size() > 0) return false;
            // Require an empty stream even when the size says zero.
            try (InputStream input = document.read()) {
                return input.read() == -1;
            }
        } catch (IOException | RuntimeException ignored) {
            return false;
        }
    }

    /** After a restart a different file can occupy the same address. */
    static boolean removeEmpty(Document document) {
        return isEmpty(document) && document.delete();
    }

    static void write(Source source, long expected, Document document) throws IOException {
        if (!isEmpty(document)) throw new NeedsNewName();
        try {
            try (InputStream input = source.open(); OutputStream output = document.open()) {
                if (count(input, output) != expected) throw new IOException();
            }
            if (sizeOf(document) != expected) throw new IOException();
        } catch (IOException | RuntimeException error) {
            if (!document.delete()) throw new LeftBehind();
            throw error;
        }
    }
}
