package app.tabiki.shell;

import java.io.IOException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/** Two Android screens can use the same private folder and the same document in Files. */
final class ExportLine {
    private static final Object FILES = new Object();
    // Keep no reference to a screen. Opening a new screen never waits for a slow folder.
    private static volatile Object latest;
    private final Object owner = new Object();
    private final WorkLine line = new WorkLine();

    ExportLine() {
        latest = owner;
    }

    boolean current() {
        return latest == owner && !line.isShutdown();
    }

    void execute(Runnable work) {
        execute(work, () -> {});
    }

    void execute(Runnable work, Runnable late) {
        line.execute(() -> {
            // Finish a write and its cleanup together. Check again after waiting, even
            // for a picker result that arrived while the old screen was still open.
            synchronized (FILES) {
                if (current()) {
                    work.run();
                    return;
                }
            }
            late.run();
        }, late);
    }

    void shutdown() {
        line.shutdown();
    }

    interface Cleanup {
        void run() throws IOException;
    }

    /** Delete all trips waits on the ticket worker. A slow folder must not hold it forever. */
    void clear(Cleanup cleanup) throws IOException {
        CompletableFuture<Void> done = new CompletableFuture<>();
        execute(() -> {
            try {
                cleanup.run();
                done.complete(null);
            } catch (IOException | RuntimeException error) {
                done.completeExceptionally(error);
            }
        }, () -> done.completeExceptionally(new IOException(WorkLine.CLOSED)));
        try {
            // If the wait ends, report the failure but leave the cleanup in line.
            done.get(2, TimeUnit.SECONDS);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt();
            throw new IOException(error);
        } catch (TimeoutException | ExecutionException error) {
            throw new IOException("Tabiki could not confirm that it removed the copy. Try again.", error);
        }
    }
}
