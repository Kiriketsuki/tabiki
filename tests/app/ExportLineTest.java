package app.tabiki.shell;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/** Android can give two screens the same cache and the same address in Files. */
public final class ExportLineTest {
    private static final byte[] NEW = {1, 2, 3};

    private static void check(boolean ok, String message) {
        if (!ok) throw new AssertionError(message);
    }

    private static void waitFor(CountDownLatch latch) throws IOException {
        try {
            if (!latch.await(8, TimeUnit.SECONDS)) throw new IOException("The other screen did not answer.");
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IOException(error);
        }
    }

    private static final class Address implements ExportCopy.Document {
        final CountDownLatch checking = new CountDownLatch(1);
        final CountDownLatch allowClose = new CountDownLatch(1);
        volatile byte[] bytes = {};
        volatile byte[] cache = {};
        boolean first = true;
        boolean closed;

        public OutputStream open() {
            closed = false;
            return new ByteArrayOutputStream() {
                @Override public void close() {
                    bytes = first ? new byte[0] : toByteArray();
                    first = false;
                    closed = true;
                }
            };
        }

        public long size() throws IOException {
            if (closed && checking.getCount() != 0) {
                checking.countDown();
                waitFor(allowClose);
                throw new IOException("The old folder lost the write.");
            }
            return bytes.length;
        }

        public InputStream read() { return new ByteArrayInputStream(bytes); }
        public boolean delete() { bytes = new byte[0]; return true; }
    }

    /** The first screen can fail before or after the new screen starts a save. */
    private static void twoScreens(boolean overlap, boolean keepPrivate) throws Exception {
        Address target = new Address();
        ExportLine first = new ExportLine();
        CountDownLatch finished = new CountDownLatch(1);
        first.execute(() -> {
            target.cache = new byte[]{8};
            try {
                ExportCopy.write(() -> new ByteArrayInputStream(target.cache), 1, target);
            } catch (IOException expected) {
                target.cache = new byte[0];
                finished.countDown();
            }
        });
        waitFor(target.checking);
        first.shutdown();
        if (!overlap) {
            target.allowClose.countDown();
            waitFor(finished);
        }
        ExportLine second = new ExportLine();
        CompletableFuture<Boolean> saved = new CompletableFuture<>();
        try {
            second.execute(() -> {
                boolean afterCleanup = finished.getCount() == 0;
                target.cache = NEW;
                try {
                    if (!keepPrivate)
                        ExportCopy.write(() -> new ByteArrayInputStream(target.cache), NEW.length, target);
                    saved.complete(afterCleanup);
                } catch (IOException error) {
                    saved.completeExceptionally(error);
                }
            });
            if (overlap) {
                // Give an independent queue a chance to enter the provider before the old answer.
                try {
                    saved.get(100, TimeUnit.MILLISECONDS);
                } catch (java.util.concurrent.TimeoutException expected) {
                    // The second screen waits for the first.
                }
            }
            target.allowClose.countDown();
            waitFor(finished);
            check(saved.get(5, TimeUnit.SECONDS), "Two screens wrote the same file at once.");
            check(Arrays.equals(NEW, keepPrivate ? target.cache : target.bytes), "The old save took the new file.");
        } finally {
            target.allowClose.countDown();
            second.shutdown();
        }
    }

    /** The old picker answered in time, but its work still waits when a new screen opens. */
    private static void queuedAnswer(boolean keepPrivate) throws Exception {
        ExportLine first = new ExportLine();
        CountDownLatch running = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch refused = new CountDownLatch(1);
        Address target = new Address();
        target.first = false;
        target.checking.countDown();
        first.execute(() -> {
            running.countDown();
            try { waitFor(release); } catch (IOException error) { throw new AssertionError(error); }
        });
        waitFor(running);
        AtomicInteger oldAnswers = new AtomicInteger();
        first.execute(() -> {
            oldAnswers.incrementAndGet();
            target.cache = new byte[0];
            target.delete();
        }, refused::countDown);
        ExportLine second = new ExportLine();
        try {
            release.countDown();
            second.clear(() -> {
                target.cache = NEW;
                if (!keepPrivate)
                    ExportCopy.write(() -> new ByteArrayInputStream(NEW), NEW.length, target);
            });
            waitFor(refused);
            check(oldAnswers.get() == 0, "The old picker still handled an answer.");
            check(Arrays.equals(NEW, keepPrivate ? target.cache : target.bytes), "A late answer took the file.");
        } finally {
            release.countDown();
            first.shutdown();
            second.shutdown();
        }
    }

    private static void oldWork() throws Exception {
        ExportLine old = new ExportLine();
        ExportLine next = new ExportLine();
        try {
            CountDownLatch refused = new CountDownLatch(1);
            AtomicInteger wrong = new AtomicInteger();
            old.execute(wrong::incrementAndGet, refused::countDown);
            old.execute(wrong::incrementAndGet);
            waitFor(refused);
            try {
                old.clear(wrong::incrementAndGet);
                throw new AssertionError("The old screen could still clear the cache.");
            } catch (IOException expected) {
                check(wrong.get() == 0, "Work from the old screen ran after the new one.");
            }
            next.clear(wrong::incrementAndGet);
            check(wrong.get() == 1, "The current screen did not clear the cache.");
        } finally {
            old.shutdown();
            next.shutdown();
        }
    }

    private static void slowFolder() throws Exception {
        ExportLine files = new ExportLine();
        WorkLine tickets = new WorkLine();
        CountDownLatch inside = new CountDownLatch(1);
        CountDownLatch finish = new CountDownLatch(1);
        CountDownLatch cleaned = new CountDownLatch(1);
        CompletableFuture<Boolean> answer = new CompletableFuture<>();
        try {
            files.execute(() -> {
                inside.countDown();
                try { waitFor(finish); } catch (IOException error) { answer.completeExceptionally(error); }
            });
            waitFor(inside);
            tickets.execute(() -> {
                try {
                    files.clear(cleaned::countDown);
                    answer.complete(false);
                } catch (IOException expected) {
                    answer.complete(true);
                }
            });
            check(answer.get(4, TimeUnit.SECONDS), "Deletion claimed success while a save still ran.");
            CountDownLatch free = new CountDownLatch(1);
            tickets.execute(free::countDown);
            check(free.await(2, TimeUnit.SECONDS), "A slow folder stopped the tickets.");
            finish.countDown();
            waitFor(cleaned);
        } finally {
            finish.countDown();
            files.shutdown();
            tickets.shutdown();
        }
    }

    private static void lateDelete() throws Exception {
        ExportLine files = new ExportLine();
        WorkLine tickets = new WorkLine();
        CountDownLatch resume = new CountDownLatch(1);
        CompletableFuture<Boolean> answer = new CompletableFuture<>();
        tickets.execute(() -> {
            try { waitFor(resume); } catch (IOException error) { answer.completeExceptionally(error); }
        });
        tickets.execute(() -> {
            try {
                files.clear(() -> answer.complete(false));
            } catch (IOException expected) {
                answer.complete(!(expected.getCause() instanceof java.util.concurrent.TimeoutException));
            }
        });
        files.shutdown();
        tickets.shutdown();
        resume.countDown();
        check(answer.get(5, TimeUnit.SECONDS), "A late deletion ran or timed out.");
    }

    public static void main(String[] args) throws Exception {
        for (boolean overlap : new boolean[]{true, false})
            for (boolean keepPrivate : new boolean[]{true, false}) twoScreens(overlap, keepPrivate);
        for (boolean keepPrivate : new boolean[]{true, false}) queuedAnswer(keepPrivate);
        oldWork();
        slowFolder();
        lateDelete();
        System.out.println("OK  An old save kept the new file and the private copy. A slow folder left tickets free.");
    }
}
