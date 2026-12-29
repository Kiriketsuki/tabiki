package app.tabiki.shell;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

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
        // The last work of the database plugin closes the connection.
        line.execute(() -> done.add(CALLS));
        line.shutdown();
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

    public static void main(String[] args) throws InterruptedException {
        keepsTheOrder();
        refusesALateCall();
        answersEachCallInARace();
        System.out.println("OK  A closed line refuses each late call and ends no thread");
    }
}
