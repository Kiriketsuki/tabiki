package app.tabiki.shell;

import java.io.DataInputStream;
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

    private static final int BLOCK = 64 * 1024;

    private static long sizeOf(Document document) throws IOException {
        long size = document.size();
        if (size >= 0) return size;
        try (InputStream input = document.read()) {
            byte[] buffer = new byte[BLOCK];
            long total = 0;
            int n;
            while ((n = input.read(buffer)) != -1) total += n;
            return total;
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

    /** A failed provider can already show another file at this address. Compare before cleanup. */
    private static boolean matchesWrite(Source source, Document document, long written, long offered) {
        try (InputStream saved = document.read()) {
            byte[] block = new byte[BLOCK];
            int n = saved.read(block);
            if (n == -1) return true;
            if (written == 0) return false;
            try (DataInputStream original = new DataInputStream(source.open())) {
                byte[] copy = new byte[BLOCK];
                do {
                    if (n > offered) return false;
                    original.readFully(copy, 0, n);
                    for (int i = 0; i < n; i++) if (copy[i] != block[i]) return false;
                    written -= n;
                    offered -= n;
                } while ((n = saved.read(block)) != -1);
                // Two files can start alike. Keep a shorter file than the writes that succeeded.
                return written <= 0;
            }
        } catch (IOException | RuntimeException ignored) {
            return false;
        }
    }

    static void write(Source source, long expected, Document document) throws IOException {
        if (!isEmpty(document)) throw new NeedsNewName();
        long written = 0, offered = 0;
        try {
            try (InputStream input = source.open(); OutputStream output = document.open()) {
                byte[] buffer = new byte[BLOCK];
                int n;
                while ((n = input.read(buffer)) != -1) {
                    // The provider can write part of this block and then throw.
                    offered += n;
                    output.write(buffer, 0, n);
                    written = offered;
                }
                if (offered != expected) throw new IOException();
            }
            if (sizeOf(document) != expected) throw new IOException();
        } catch (IOException | RuntimeException error) {
            if (!matchesWrite(source, document, written, offered) || !document.delete()) throw new LeftBehind();
            throw error;
        }
    }
}
