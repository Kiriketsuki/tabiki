package app.tabiki.shell;

import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * The one line of work of a plugin. Each plugin with work of its own uses it.
 *
 * Android can end the page while its calls still wait. Capacitor gives them to the plugin
 * after the old screen closed the line. An error there ends the whole app, so late work
 * never throws. Its page is gone, and the new page asks again.
 */
class WorkLine extends ThreadPoolExecutor {

    static final String CLOSED = "This page is gone, so its work stops.";

    WorkLine() {
        super(1, 1, 0, TimeUnit.SECONDS, new LinkedBlockingQueue<>());
    }

    /** For work that nobody waits for. */
    @Override
    public void execute(Runnable work) {
        execute(work, () -> {});
    }

    /**
     * For a call of the page, which always gets an answer: "late" refuses it.
     * A question before the work is not enough, because the line can close in between.
     */
    void execute(Runnable work, Runnable late) {
        if (!isTaken(work)) late.run();
    }

    private synchronized boolean isTaken(Runnable work) {
        try {
            super.execute(work);
            return true;
        } catch (RejectedExecutionException closed) {
            return false;
        }
    }

    /** Closes the line. No call comes between the last work and the end, or behind it. */
    synchronized void finish(Runnable last) {
        execute(last);
        shutdown();
    }
}
