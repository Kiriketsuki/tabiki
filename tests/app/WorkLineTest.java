package app.tabiki.shell;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** The page of a screen can go while its calls still wait. None of them may end the app. */
public final class WorkLineTest {
    private static final int RACES = 2_000;
    private static final int CALLS = 20;

    private static void check(boolean isRight, String message) {
        if (!isRight) throw new AssertionError(message);
    }

    private static void waitForEnd(WorkLine line) throws InterruptedException {
        check(line.awaitTermination(10, TimeUnit.SECONDS), "The line did not end.");
    }

    private static void keepsTheOrder() throws InterruptedException {
        WorkLine line = new WorkLine();
        List<Integer> done = new ArrayList<>();
        for (int i = 0; i < CALLS; i++) {
            int number = i;
            line.execute(() -> done.add(number), () -> done.add(-1));
        }
        line.finish(() -> done.add(CALLS));
        waitForEnd(line);
        check(done.size() == CALLS + 1, "The line lost work from before its end.");
        for (int i = 0; i <= CALLS; i++) check(done.get(i) == i, "The line changed the order.");
    }

    /** The old work still runs, as in the log of issue 662. */
    private static void refusesALateCall() throws InterruptedException {
        WorkLine line = new WorkLine();
        CountDownLatch end = new CountDownLatch(1);
        AtomicInteger ran = new AtomicInteger();
        AtomicInteger refused = new AtomicInteger();
        line.execute(() -> {
            try {
                end.await();
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
            }
        });
        line.shutdown();
        line.execute(ran::incrementAndGet, refused::incrementAndGet);
        line.execute(ran::incrementAndGet);
        end.countDown();
        waitForEnd(line);
        line.execute(ran::incrementAndGet, refused::incrementAndGet);
        check(ran.get() == 0, "Late work ran.");
        check(refused.get() == 2, "A late call got no refusal.");
    }

    /** The database closes last. A late "open" after that would keep the file open. */
    private static void letsNoCallBehindTheLastWork() throws InterruptedException {
        List<String> done = Collections.synchronizedList(new ArrayList<>());
        CountDownLatch isClosing = new CountDownLatch(1);
        AtomicReference<Thread> page = new AtomicReference<>();
        WorkLine line = new WorkLine() {
            @Override
            public void shutdown() {
                // The last work already stands in the line, and the call of the page comes now.
                isClosing.countDown();
                waitUntilItStops(page.get());
                super.shutdown();
            }
        };
        page.set(new Thread(() -> {
            try {
                isClosing.await();
            } catch (InterruptedException error) {
                return;
            }
            line.execute(() -> done.add("open"), () -> done.add("refused"));
        }));
        page.get().start();
        line.execute(() -> done.add("run"));
        line.finish(() -> done.add("close"));
        page.get().join();
        waitForEnd(line);
        check(!done.contains("open"), "A late call ran behind the last work: " + done);
        check(done.contains("refused"), "The late call got no refusal: " + done);
        check(done.indexOf("run") < done.indexOf("close"), "The line changed the order: " + done);
    }

    /** The thread ends when its call came through, and it blocks when the line holds it back. */
    private static void waitUntilItStops(Thread page) {
        long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (page.getState() != Thread.State.BLOCKED && page.getState() != Thread.State.TERMINATED) {
            check(System.nanoTime() < end, "The call of the page did not come.");
            Thread.onSpinWait();
        }
    }

    /** A question before the work leaves a gap, and the line can close in it. */
    private static void answersEachCallInARace() throws InterruptedException {
        for (int race = 0; race < RACES; race++) {
            WorkLine line = new WorkLine();
            AtomicInteger answers = new AtomicInteger();
            AtomicInteger faults = new AtomicInteger();
            CountDownLatch start = new CountDownLatch(1);
            Thread page = new Thread(() -> {
                start.countDown();
                for (int i = 0; i < CALLS; i++) line.execute(answers::incrementAndGet, answers::incrementAndGet);
            });
            page.setUncaughtExceptionHandler((thread, error) -> faults.incrementAndGet());
            page.start();
            start.await();
            line.shutdown();
            page.join();
            waitForEnd(line);
            check(faults.get() == 0, "A late call ended the thread of the calls.");
            check(answers.get() == CALLS, "A call got no answer, or two.");
        }
    }

    public static void main(String[] args) {
        try {
            keepsTheOrder();
            refusesALateCall();
            letsNoCallBehindTheLastWork();
            answersEachCallInARace();
        } catch (Throwable fault) {
            fault.printStackTrace();
            // After a fault, a line can still wait for work, and Java would never end.
            System.exit(1);
        }
        System.out.println("OK  A closed line refuses each late call and ends no thread");
    }
}
