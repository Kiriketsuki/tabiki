package app.tabiki.shell;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;

/** A documents provider can refuse a write, fail on close or report no size. */
public final class ExportCopyTest {
    private static final byte[] FILE = new byte[2_100_007];

    private static final class Folder implements ExportCopy.Document {
        private final String fault;
        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        private boolean closed;
        private boolean deleted;
        private boolean read;
        private boolean opened;

        Folder(String fault) {
            this.fault = fault;
        }

        public OutputStream open() throws IOException {
            opened = true;
            if (fault.equals("open") || fault.equals("old")) throw new IOException();
            bytes.reset();
            return new OutputStream() {
                @Override public void write(int b) throws IOException {
                    if (fault.equals("write") && bytes.size() > 100_000) throw new IOException();
                    bytes.write(b);
                }
                @Override public void close() throws IOException {
                    closed = true;
                    if (fault.equals("close")) throw new IOException();
                }
            };
        }

        public long size() throws IOException {
            if (!opened) {
                if (fault.equals("unreadable")) throw new IOException();
                if (fault.equals("old zero")) return 0;
                return fault.equals("old pipe") ? -1 : bytes.size();
            }
            if (!closed) throw new AssertionError("Size came before close");
            if (fault.equals("unknown") || fault.equals("short read")) return -1;
            if (fault.equals("short") || fault.equals("refuse delete")) return bytes.size() - 1;
            if (fault.equals("long")) return bytes.size() + 1;
            return bytes.size();
        }

        public InputStream read() {
            if (!opened) return new ByteArrayInputStream(bytes.toByteArray());
            read = true;
            return new ByteArrayInputStream(bytes.toByteArray(), 0, bytes.size() - (fault.equals("short read") ? 1 : 0));
        }

        public boolean delete() {
            deleted = true;
            return !fault.equals("refuse delete");
        }
    }

    public static void main(String[] args) throws IOException {
        for (int i = 0; i < FILE.length; i++) FILE[i] = (byte) (i * 37);
        for (String kind : new String[]{"old", "old pipe", "old zero", "unreadable"}) {
            Folder target = new Folder(kind);
            byte[] before = {4, 8, 15, 16};
            target.bytes.write(before);
            try {
                ExportCopy.write(() -> new ByteArrayInputStream(FILE), FILE.length, target);
                throw new AssertionError("The old file changed: " + kind);
            } catch (ExportCopy.NeedsNewName expected) {
                if (target.opened || target.deleted || !Arrays.equals(before, target.bytes.toByteArray()))
                    throw new AssertionError("The save touched an older file: " + kind);
            }
        }
        for (String kind : new String[]{"size", "unknown"}) {
            Folder target = new Folder(kind);
            ExportCopy.write(() -> new ByteArrayInputStream(FILE), FILE.length, target);
            if (!target.closed || target.deleted || target.read != kind.equals("unknown")
                || !Arrays.equals(target.bytes.toByteArray(), FILE)) throw new AssertionError(kind);
        }
        for (String fault : new String[]{"open", "write", "close", "short", "long", "short read", "refuse delete", "source", "missing"}) {
            Folder target = new Folder(fault);
            try {
                ExportCopy.write(() -> {
                    if (fault.equals("missing")) throw new IOException();
                    return new ByteArrayInputStream(FILE);
                }, FILE.length + (fault.equals("source") ? 1 : 0), target);
                throw new AssertionError("A bad save counted: " + fault);
            } catch (IOException error) {
                if (!target.deleted || (error instanceof ExportCopy.LeftBehind) != fault.equals("refuse delete"))
                    throw new AssertionError("Missing cleanup result: " + fault);
            }
        }
        System.out.println("OK  Android checked the closed document and removed incomplete copies");
    }
}
