package app.tabiki.shell;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;

/** Android can open a second screen before it tells the first one to close. */
public final class ScreenLockTest {
    private static final byte[] TICKET = {4, 5, 6};

    private static void check(boolean ok, String why) {
        if (!ok) throw new AssertionError(why);
    }

    private static void waitFor(CountDownLatch latch) throws InterruptedException {
        check(latch.await(5, TimeUnit.SECONDS), "The other screen did not answer.");
    }

    private static boolean refused(ScreenLock.Screen screen, Callable<?> work) throws Exception {
        try {
            screen.use(work);
            return false;
        } catch (IllegalStateException error) {
            if (!WorkLine.CLOSED.equals(error.getMessage())) throw error;
            return true;
        }
    }

    /** A queued delete must leave the next ticket alone, in either order of close and open. */
    private static void oldTicket(boolean closeFirst, boolean finish) throws Exception {
        Path folder = Files.createTempDirectory("tabiki-test-");
        Path ticket = folder.resolve("ticket");
        Path part = folder.resolve("piece");
        ScreenLock files = new ScreenLock();
        var first = files.open();
        WorkLine old = new WorkLine();
        CountDownLatch nextSaved = new CountDownLatch(1);
        try {
            FutureTask<Boolean> stale = new FutureTask<>(() -> {
                waitFor(nextSaved);
                return refused(first, () -> finish ? Files.move(part, ticket) : Files.deleteIfExists(ticket));
            });
            old.execute(stale);
            if (closeFirst) old.shutdown();
            var next = files.open();
            next.use(() -> Files.write(finish ? part : ticket, TICKET));
            if (!closeFirst) old.shutdown();
            nextSaved.countDown();
            check(stale.get(5, TimeUnit.SECONDS), "The first screen still changed a ticket.");
            if (finish) next.use(() -> Files.move(part, ticket));
            check(Arrays.equals(TICKET, Files.readAllBytes(ticket)), "The three bytes of the new ticket changed.");
            check(refused(first, () -> Files.deleteIfExists(ticket)), "The old screen took a later call.");
            check(next.use(() -> Files.deleteIfExists(ticket)), "The new screen could not delete the ticket.");
        } finally {
            nextSaved.countDown();
            old.shutdown();
            check(old.awaitTermination(5, TimeUnit.SECONDS), "Old work stayed in line.");
            Files.deleteIfExists(ticket);
            Files.deleteIfExists(part);
            Files.deleteIfExists(folder);
        }
    }

    /** Pause a move or a statement. Work already inside can finish. A waiting call must check again. */
    private static void whileBusy(boolean replaceAgain) throws Exception {
        ScreenLock files = new ScreenLock();
        var first = files.open();
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch resume = new CountDownLatch(1);
        FutureTask<Void> move = new FutureTask<>(() -> first.use(() -> {
            entered.countDown();
            waitFor(resume);
            return null;
        }));
        new Thread(move).start();
        try {
            waitFor(entered);
            var second = files.open();
            FutureTask<Boolean> change = new FutureTask<>(() -> refused(second, () -> true));
            Thread waiting = new Thread(change);
            waiting.start();
            long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (waiting.getState() != Thread.State.BLOCKED) {
                check(!change.isDone(), "Two screens touched the files at once.");
                check(System.nanoTime() < end, "The other worker did not wait.");
                Thread.onSpinWait();
            }
            if (replaceAgain) files.open();
            resume.countDown();
            move.get(5, TimeUnit.SECONDS);
            check(change.get(5, TimeUnit.SECONDS) == replaceAgain, "The waiting screen missed a change of owner.");
        } finally {
            resume.countDown();
        }
    }

    /** An old screen can get a delete after the new save, even before Android closes it. */
    private static void lateDatabaseCall() throws Exception {
        ScreenLock database = new ScreenLock();
        var first = database.open();
        StringBuilder steps = new StringBuilder();
        first.use(() -> steps.append("open "));
        var second = database.open();
        second.ifCurrent(() -> steps.append("close "));
        second.use(() -> steps.append("open save "));
        check(refused(first, () -> steps.append("delete ")), "The old screen could still delete the database.");
        first.ifCurrent(() -> steps.append("close "));
        second.ifCurrent(() -> steps.append("close"));
        check(steps.toString().equals("open close open save close"), "An old close came too late: " + steps);
    }

    /** The camera and the report menu can wait on the main thread after file work ends. */
    private static void waitingMenu() {
        ScreenLock files = new ScreenLock();
        var first = files.open();
        WorkLine previous = new WorkLine();
        WorkLine next = new WorkLine();
        StringBuilder replies = new StringBuilder();
        Runnable open = () -> replies.append("open ");
        Runnable cancel = () -> replies.append("cancel ");
        try {
            Runnable old = first.menu(previous, open, cancel);
            var second = files.open();
            old.run();
            second.menu(next, open, cancel).run();
            Runnable last = second.menu(next, open, cancel);
            next.shutdown();
            last.run();
            check(replies.toString().equals("cancel open cancel "), "A menu reached the wrong screen: " + replies);
        } finally {
            previous.shutdown();
            next.shutdown();
        }
    }

    public static void main(String[] args) throws Exception {
        for (boolean before : new boolean[]{true, false}) {
            oldTicket(before, false);
            oldTicket(before, true);
            whileBusy(before);
        }
        lateDatabaseCall();
        waitingMenu();
        System.out.println("OK  An old screen left the new ticket and database alone.");
    }
}
