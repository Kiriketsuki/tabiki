package app.tabiki.shell;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/** These are ordinary files in a new test folder. No database of a person is opened. */
public final class TripRemovalTest {
    private static final class Stop extends Error {}

    private static void check(boolean ok, String what) {
        if (!ok) throw new AssertionError(what);
    }

    private static final class Phone implements AutoCloseable {
        final Path root = Files.createTempDirectory("tabiki-removal-");
        final Path home = Files.createDirectory(root.resolve("files"));
        final Path privateFolder = Files.createDirectory(root.resolve("private"));
        final Path mark = privateFolder.resolve("trip-removal");
        final Path restore = privateFolder.resolve("restored");
        final Path db = Files.createDirectory(root.resolve("database")).resolve("tabiki.db");
        final Path tickets = home.resolve("tickets");
        final Path waiting = home.resolve("tickets-waiting");
        final Path ticket = tickets.resolve("booking/file");
        int calls;
        int stop;

        Phone() throws IOException {
            Files.writeString(db, "original");
            Files.createDirectories(ticket.getParent());
            Files.writeString(ticket, "old ticket");
        }

        TripRemoval removal() {
            return new TripRemoval(db.toFile(), home.toFile(), privateFolder.toFile(), restore.toFile(), dir -> {
                check(dir.isDirectory(), "The folder for a flush is missing.");
                if (++calls == stop) throw new Stop();
            });
        }

        String revision() throws Exception {
            return removal().choices("-").revision;
        }

        boolean delete() throws Exception {
            return removal().delete(revision(), false, () -> {});
        }

        String open() throws Exception {
            TripRemoval work = removal();
            String id = work.beforeOpen();
            if (!Files.exists(db)) Files.createFile(db);
            return id;
        }

        void cut(int at) throws Exception {
            revision();
            stop = calls + at;
            try {
                delete();
                throw new AssertionError("No stop.");
            } catch (Stop expected) {
                stop = 0;
            }
        }

        void replace() throws IOException {
            Files.writeString(db, "replacement");
            Files.createDirectories(ticket.getParent());
            Files.writeString(ticket, "new ticket");
        }

        void intact() throws IOException {
            check(Files.readString(db).equals("replacement"), "A new database changed.");
            check(Files.readString(ticket).equals("new ticket"), "A new ticket changed.");
        }

        @Override public void close() throws IOException {
            try (var paths = Files.walk(root)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.delete(path);
            }
        }
    }

    private static void stopped(int at) throws Exception {
        try (Phone p = new Phone()) {
            p.cut(at);
            p.open();
            p.open();
            if (at == 1) {
                check(Files.readString(p.db).equals("original"), "The old database changed.");
                check(Files.readString(p.ticket).equals("old ticket"), "The old ticket changed.");
                return;
            }
            check(Files.size(p.db) == 0 && !Files.exists(p.tickets), "The old files stayed live.");
            try (var folders = Files.list(p.waiting)) {
                Path[] all = folders.toArray(Path[]::new);
                check(all.length == 1, "The folder moved twice.");
                check(Files.readString(all[0].resolve("booking/file")).equals("old ticket"), "Ticket bytes changed.");
            }
            p.replace();
            p.open();
            p.intact();
        }
        try (Phone p = new Phone()) {
            p.cut(at);
            p.replace();
            String id = p.open();
            check((id != null) == (at >= 3 && at <= 5), "Wrong reference check.");
            if (id != null) {
                p.removal().checked("old answer");
                check(id.equals(p.open()), "A late page cleared the check.");
                p.removal().checked(id);
            }
            check(p.open() == null, "The check ran twice.");
            p.intact();
        }
    }

    private static void preserve() throws Exception {
        try (Phone p = new Phone()) {
            Files.delete(p.db);
            p.open();
            p.open();
            check(Files.exists(p.ticket), "A missing database alone lost a ticket.");
            for (String bytes : new String[]{"", "1 REMOVED", "1 REMOVED broken", "2 RETIRED x", "x".repeat(256)}) {
                Files.writeString(p.mark, bytes);
                TripRemoval damaged = p.removal();
                check(damaged.beforeOpen() == null && damaged.skipCleanup, "An invalid record allowed cleanup.");
                check(p.open() == null, "Damage armed a second start.");
                p.removal().requireWritable();
                check(Files.exists(p.db) && Files.exists(p.ticket), "A damaged record removed data.");
            }
            Files.delete(p.mark);
            Files.createDirectory(p.mark);
            TripRemoval unreadable = p.removal();
            check(unreadable.beforeOpen() == null && unreadable.skipCleanup, "A read failure permitted cleanup.");
            check(Files.isDirectory(p.mark), "A read failure replaced the record.");
        }
        try (Phone p = new Phone()) {
            p.cut(3);
            Files.createFile(p.restore);
            p.replace();
            p.open();
            Files.delete(p.restore);
            p.open();
            p.intact();
        }
        try (Phone p = new Phone()) {
            String revision = p.revision();
            Files.createDirectory(p.privateFolder.resolve("trip-removal-next"));
            try {
                p.removal().delete(revision, false, () -> { throw new AssertionError("The phone closed the database."); });
                throw new AssertionError("A failed first write allowed a delete.");
            } catch (IOException expected) {
                check(Files.exists(p.db) && Files.exists(p.ticket), "A failed first write lost data.");
            }
        }
    }

    private static void full(int failures) throws Exception {
        try (Phone p = new Phone()) {
            int[] left = {failures};
            boolean[] closed = {false};
            TripRemoval full = new TripRemoval(p.db.toFile(), p.home.toFile(), p.privateFolder.toFile(),
                p.restore.toFile(), dir -> {
                    if (left[0]-- > 0) throw new IOException("sync", new IOException("ENOSPC"));
                });
            for (int attempt = 0; attempt < 2; attempt++) {
                try {
                    check(full.delete(p.revision(), false, () -> closed[0] = true), "A retry left a ticket.");
                    check(attempt == 1 && failures == 1, "Wrong retry.");
                    break;
                } catch (TripRemoval.Full expected) {
                    check(!closed[0] && Files.exists(p.db) && Files.exists(p.ticket), "A full phone lost data.");
                }
            }
            if (failures == 1) {
                check(closed[0] && !Files.exists(p.db) && !Files.exists(p.ticket), "The retry failed.");
            } else {
                p.removal().requireWritable();
                check(p.open() == null, "A failed first flush left an armed delete.");
                check(Files.readString(p.ticket).equals("old ticket"), "An old ticket changed.");
            }
        }
    }

    private static void retry() throws Exception {
        try (Phone p = new Phone()) {
            for (String suffix : new String[]{"-journal", "-wal", "-shm"}) Files.createFile(Path.of(p.db + suffix));
            Files.createFile(p.waiting);
            check(!p.delete(), "A failed move went unnoticed.");
            check(!Files.exists(p.db) && Files.exists(p.ticket), "The failed move changed a ticket.");
            for (String suffix : new String[]{"-journal", "-wal", "-shm"}) {
                check(!Files.exists(Path.of(p.db + suffix)), "A side file stayed.");
            }
            try {
                p.removal().requireWritable();
                throw new AssertionError("A ticket could come back before open.");
            } catch (IOException expected) { /* A replacement must wait. */ }
            Files.delete(p.waiting);
            p.open();
            p.open();
            check(!Files.exists(p.ticket), "The move was not recovered.");
        }
        try (Phone p = new Phone()) {
            Files.createFile(p.waiting);
            check(!p.delete(), "The move must fail.");
            String id = p.open();
            check(id != null, "No check after a second fault.");
            p.removal().requireWritable();
            p.replace();
            Files.delete(p.waiting);
            check(id.equals(p.open()), "Lost the reference check.");
            p.intact();
            check(p.delete(), "The second delete failed.");
            p.removal().checked(id);
            check(p.open() == null && !Files.exists(p.ticket), "The old reply undid the second delete.");
        }
    }

    private static void handover(boolean first) throws Exception {
        try (Phone p = new Phone()) {
            ScreenLock database = new ScreenLock();
            ScreenLock files = new ScreenLock();
            var old = database.open();
            var oldFiles = files.open();
            CountDownLatch listing = new CountDownLatch(1);
            CountDownLatch answer = new CountDownLatch(1);
            FutureTask<Boolean> list = new FutureTask<>(() -> {
                boolean found = oldFiles.use(() -> Files.exists(p.ticket));
                listing.countDown();
                check(answer.await(5, TimeUnit.SECONDS), "No reply.");
                return found;
            });
            new Thread(list).start();
            check(listing.await(5, TimeUnit.SECONDS), "No list.");
            if (first) synchronized (TripRemoval.GATE) {
                check(old.use(p::delete), "The delete did not finish.");
            }
            var next = database.open();
            var newFiles = files.open();
            try {
                synchronized (TripRemoval.GATE) {
                    next.use(p::open);
                    newFiles.use(() -> { p.removal().requireWritable(); p.replace(); return null; });
                    try {
                        old.use(p::delete);
                        throw new AssertionError("A stale screen removed the new trip.");
                    } catch (IllegalStateException expected) {
                        check(WorkLine.CLOSED.equals(expected.getMessage()), "Wrong refusal.");
                    }
                }
            } finally {
                answer.countDown();
            }
            check(list.get(5, TimeUnit.SECONDS), "Lost the reply.");
            p.open();
            p.intact();
        }
    }

    private static String id() {
        return java.util.UUID.randomUUID().toString();
    }

    private static void choices() throws Exception {
        try (Phone p = new Phone()) {
            String a = id(), b = id();
            TripRemoval.Choice first = p.removal().choices(a);
            check(first.signInId.equals(a) && first.generation.equals("0"), "The first sign-in did not carry over.");
            check(p.removal().choices(b).signInId.equals(a), "The upgrade ran twice.");
            Path next = p.privateFolder.resolve("trip-removal-next");
            Files.createDirectory(next);
            try {
                p.removal().select(first.revision, "-");
                throw new AssertionError("A failed write signed out.");
            } catch (IOException expected) {
                check(p.removal().choices(null).signInId.equals(a), "A failed write changed the decision.");
            }
            Files.delete(next);
            p.stop = p.calls + 1;
            try {
                p.removal().select(first.revision, "-");
                throw new AssertionError("The first sign-out did not stop.");
            } catch (Stop expected) {
                p.stop = 0;
            }
            p.open();
            TripRemoval.Choice out = p.removal().choices(a);
            check(out.signInId.equals("-"), "An old page brought back the first sign-in.");
            TripRemoval.Choice later = p.removal().select(out.revision, b);
            try {
                p.removal().select(first.revision, "-");
                throw new AssertionError("An old page signed out a new planner.");
            } catch (IOException expected) {
                check(p.removal().choices(null).signInId.equals(b), "A new sign-in changed.");
            }
            try {
                p.removal().delete(out.revision, true, () -> {});
                throw new AssertionError("A stale delete took effect.");
            } catch (IOException expected) {
                check(Files.exists(p.db), "A stale delete removed a database.");
            }
            p.removal().select(later.revision, "-");
            p.open();
            p.open();
            check(p.removal().choices(a).signInId.equals("-"), "An older sign-in returned.");
            try {
                p.removal().select(p.removal().choices(null).revision, "not a random name");
                throw new AssertionError("A plain value entered the record.");
            } catch (IOException expected) {
                check(!Files.readString(p.mark).contains("not a random name"), "The record contains text.");
            }
            Files.writeString(p.mark, "invalid");
            p.open();
            p.open();
            check(p.removal().choices(a).signInId.equals("-"), "Damage restored a sign-in.");
            p.removal().requireWritable();
        }
        try (Phone p = new Phone()) {
            Files.createFile(p.restore);
            check(p.removal().choices(id()).signInId.equals("-"), "A restore adopted a page sign-in.");
        }
    }

    private static void interruptedChoice(boolean signOut, int at) throws Exception {
        try (Phone p = new Phone()) {
            String first = id();
            TripRemoval.Choice initial = p.removal().choices(first);
            p.stop = p.calls + at;
            try {
                p.removal().delete(initial.revision, signOut, () -> {});
                throw new AssertionError("No stop during the choice.");
            } catch (Stop expected) {
                p.stop = 0;
            }
            p.open();
            p.open();
            TripRemoval.Choice after = p.removal().choices(first);
            boolean removed = at > 1;
            check(after.signInId.equals(removed && signOut ? "-" : first), "The checkbox changed.");
            check(after.generation.equals("0") != removed, "The notes changed at the wrong step.");
            TripRemoval.Choice next = p.removal().select(after.revision, id());
            p.open();
            check(p.removal().choices(first).signInId.equals(next.signInId), "A checkbox ran twice.");
            check(p.removal().delete(next.revision, !signOut, () -> {}), "The second delete failed.");
            p.open();
            TripRemoval.Choice second = p.removal().choices(first);
            check(!second.generation.equals(after.generation), "Two deletions shared a generation.");
            check(second.signInId.equals(signOut ? next.signInId : "-"), "The second checkbox changed.");
        }
    }

    private static void spaceForChoices() throws Exception {
        try (Phone p = new Phone()) {
            String old = p.removal().choices(id()).revision;
            Path spare = p.privateFolder.resolve("removal-spare");
            check(Files.size(spare) == 16384, "No room reserved.");
            TripRemoval monitor = new TripRemoval(p.db.toFile(), p.home.toFile(), p.privateFolder.toFile(),
                p.restore.toFile(), directory -> check(!Files.exists(spare), "A sign-out kept the reserve."));
            TripRemoval.Choice out = monitor.select(old, "-");
            check(Files.size(spare) == 16384, "No reserve after sign-out.");
            TripRemoval.Choice next = monitor.select(out.revision, id());
            check(Files.size(spare) == 16384, "No reserve after sign-in.");
            TripRemoval full = new TripRemoval(p.db.toFile(), p.home.toFile(), p.privateFolder.toFile(),
                p.restore.toFile(), directory -> { throw new IOException("EDQUOT"); });
            try {
                full.select(next.revision, "-");
                throw new AssertionError("Did not report the full phone.");
            } catch (TripRemoval.Full expected) {
                int before = p.calls;
                check(p.removal().confirm().signInId.equals("-"), "Lost the write before the flush.");
                check(p.calls == before + 1 && Files.size(spare) == 16384, "A lost answer needs a flush.");
            }
        }
    }

    public static void main(String[] args) throws Exception {
        choices();
        spaceForChoices();
        for (int at = 1; at <= 6; at++) {
            interruptedChoice(true, at);
            interruptedChoice(false, at);
        }
        for (int at = 1; at <= 6; at++) stopped(at);
        preserve();
        full(1);
        full(2);
        retry();
        handover(false);
        handover(true);
        System.out.println("Both screens, six stops, two deletions and both sign-out choices passed.");
    }
}
