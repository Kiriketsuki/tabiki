package app.tabiki.shell;

import java.util.concurrent.Callable;

/** Every screen has its own worker, but all screens of the app share the same files. */
final class ScreenLock {
    // Keep only the identity of a screen here. Never keep an Activity or its worker.
    private volatile Screen latest;

    /** Android opens the next screen on the main thread. It must never wait for disk work. */
    Screen open() {
        return latest = new Screen();
    }

    final class Screen {
        private Screen() {}

        boolean current() {
            return latest == this;
        }

        void requireCurrent() {
            if (!current()) throw new IllegalStateException(WorkLine.CLOSED);
        }

        /** Check on the main thread, where Android opens and closes screens. */
        Runnable menu(WorkLine line, Runnable open, Runnable cancel) {
            return () -> {
                if (current() && !line.isShutdown()) open.run();
                else cancel.run();
            };
        }

        /** Check after waiting. A move or a statement that already started can finish first. */
        <T> T use(Callable<T> work) throws Exception {
            synchronized (ScreenLock.this) {
                requireCurrent();
                return work.call();
            }
        }

        /** Startup and shutdown have no page waiting for an answer. */
        void ifCurrent(Runnable work) {
            synchronized (ScreenLock.this) {
                if (current()) work.run();
            }
        }
    }
}
