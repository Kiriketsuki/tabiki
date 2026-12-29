package app.tabiki.shell;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.NoSuchFileException;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.UUID;

/**
 * The only writer that can remove a database is the confirmed delete. A later
 * start can move the old tickets, but only before a new database opens.
 */
final class TripRemoval {
    // Take this on the workers, before either screen lock. Never hold it to answer a call.
    static final Object GATE = new Object();

    interface Sync {
        void folder(File directory) throws Exception;
    }

    private final File database;
    private final File home;
    private final File mark;
    private final File spare;
    private final File restored;
    private final Sync sync;
    boolean skipCleanup;
    File moved;

    TripRemoval(File database, File home, File privateFolder, File restored, Sync sync) {
        this.database = database;
        this.home = home;
        this.mark = new File(privateFolder, "trip-removal");
        this.spare = new File(privateFolder, "removal-spare");
        this.restored = restored;
        this.sync = sync;
    }

    static boolean present(File file) throws IOException {
        try {
            Files.readAttributes(file.toPath(), BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS);
            return true;
        } catch (NoSuchFileException missing) {
            return false;
        }
    }

    // A little room to record the decision even when the phone later fills up.
    void reserve() {
        try {
            if (!present(spare)) {
                try (FileOutputStream out = new FileOutputStream(spare)) {
                    out.write(new byte[16384]);
                    out.getFD().sync();
                }
            }
        } catch (IOException ignored) {
            // The first write of the actual record is mandatory.
        }
    }

    private enum Stage { INTENT, REMOVED, CHECK, RETIRED }

    private static final class Damaged extends IOException {}

    /** Only a failure at the first write permits the page to make room and try again. */
    static final class Full extends IOException {}

    private static boolean full(Exception failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            // Android wraps the errno in a FileNotFoundException or a SyncFailedException.
            String text = cause.getMessage();
            if (text != null && (text.contains("ENOSPC") || text.contains("EDQUOT") ||
                text.contains("No space left on device") || text.contains("Disk quota exceeded"))) return true;
        }
        return false;
    }

    private static final class Note {
        final Stage stage;
        final String id;

        Note(Stage stage, String id) {
            this.stage = stage;
            this.id = id;
        }

        String text() {
            return "1 " + stage + " " + id;
        }
    }

    private Note read() throws IOException {
        if (!present(mark)) return null;
        BasicFileAttributes info = Files.readAttributes(mark.toPath(), BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS);
        if (!info.isRegularFile()) throw new IOException();
        if (info.size() > 80) throw new Damaged();
        String text = new String(Files.readAllBytes(mark.toPath()), StandardCharsets.US_ASCII);
        String[] parts = text.split(" ");
        if (parts.length != 3) throw new Damaged();
        try {
            Note note = new Note(Stage.valueOf(parts[1]), UUID.fromString(parts[2]).toString());
            if (note.text().equals(text)) return note;
        } catch (IllegalArgumentException ignored) {
            // Only our complete record permits a move.
        }
        throw new Damaged();
    }

    private void save(Stage stage, String id) throws Exception {
        File next = new File(mark.getParentFile(), "trip-removal-next");
        try (FileOutputStream out = new FileOutputStream(next)) {
            out.write(new Note(stage, id).text().getBytes(StandardCharsets.US_ASCII));
            out.getFD().sync();
        }
        Files.move(next.toPath(), mark.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        sync.folder(mark.getParentFile());
    }

    /** A failure before removal must leave the tickets and the database together. */
    boolean delete(Runnable close) throws Exception {
        String id = UUID.randomUUID().toString();
        try {
            Files.deleteIfExists(spare.toPath());
            save(Stage.INTENT, id);
        } catch (Exception fault) {
            if (full(fault)) throw new Full();
            throw fault;
        }
        // A full disk at the first write must leave the open trips usable.
        close.run();
        Files.deleteIfExists(database.toPath());
        try {
            retire(new Note(Stage.INTENT, id));
            return true;
        } catch (Exception unfinished) {
            // The caller must tell the person the trips are gone even if a file stayed.
            return false;
        }
    }

    /** Never replay database deletion. Return a reference check only for a confirmed removal. */
    String beforeOpen() throws Exception {
        Note note;
        try {
            note = read();
        } catch (Damaged damaged) {
            // We read the bytes. They cannot authorize a move, even after another restart.
            skipCleanup = true;
            try {
                save(Stage.RETIRED, UUID.randomUUID().toString());
            } catch (Exception unavailable) {
                // The trips still open. Try to disarm the damage at the next start.
            }
            return null;
        } catch (IOException unavailable) {
            skipCleanup = true;
            return null;
        }
        if (note == null || note.stage == Stage.RETIRED) {
            reserve();
            return null;
        }
        boolean exists = present(database);
        try {
            skipCleanup = present(restored);
            if (skipCleanup || (note.stage == Stage.INTENT && exists) ||
                (note.stage == Stage.CHECK && !exists)) {
                skipCleanup = true;
                save(Stage.RETIRED, note.id);
                return null;
            }
            if (exists) {
                if (note.stage == Stage.REMOVED) save(Stage.CHECK, note.id);
                return note.id;
            }
            try {
                retire(note);
                return null;
            } catch (Exception unfinished) {
                Note latest = read();
                if (latest == null || latest.stage != Stage.REMOVED || !latest.id.equals(note.id)) throw unfinished;
                // A persistent move fault must not leave the next database open to a later move.
                save(Stage.CHECK, note.id);
                return note.id;
            }
        } catch (Exception fault) {
            if (!exists) throw fault;
            // Still open existing trips. Publication has its own guard.
            skipCleanup = true;
            return null;
        }
    }

    private void retire(Note note) throws Exception {
        if (present(database)) throw new IOException();
        for (String suffix : new String[]{"-journal", "-wal", "-shm"}) {
            Files.deleteIfExists(new File(database.getPath() + suffix).toPath());
        }
        sync.folder(database.getParentFile());
        if (note.stage == Stage.INTENT) save(Stage.REMOVED, note.id);
        File tickets = new File(home, "tickets");
        File waiting = new File(home, "tickets-waiting");
        if (present(tickets)) {
            Files.createDirectories(waiting.toPath());
            File old = new File(waiting, note.id);
            if (present(old) || present(database)) throw new IOException();
            Files.move(tickets.toPath(), old.toPath(), StandardCopyOption.ATOMIC_MOVE);
            moved = old;
        }
        if (present(waiting)) sync.folder(waiting);
        sync.folder(home);
        save(Stage.RETIRED, note.id);
    }

    /** A late reply from a page must never acknowledge a newer deletion. */
    void checked(String id) throws Exception {
        Note note = read();
        if (note != null && note.stage == Stage.CHECK && note.id.equals(id)) {
            save(Stage.RETIRED, id);
        }
    }

    void requireWritable() throws Exception {
        Note note = read();
        if (!present(database) || (note != null && note.stage == Stage.REMOVED)) {
            throw new IOException("The tickets are not ready.");
        }
        // With the gate held and the database still here, a failed first flush can
        // leave an intent, but a delete cannot still be running.
        if (note != null && note.stage == Stage.INTENT) save(Stage.RETIRED, note.id);
    }
}
