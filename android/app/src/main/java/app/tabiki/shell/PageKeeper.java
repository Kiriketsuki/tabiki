package app.tabiki.shell;

import android.net.Uri;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.Logger;
import com.getcapacitor.WebViewListener;
import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Android can end the part of the app that draws the page, for example when another app
 * needs the memory. Without an answer from here, Android then ends the whole app.
 *
 * The first time, the same page comes back. If it goes again within a minute, the page
 * itself can be the reason, so the first page of the app comes. After the third time,
 * Android ends the app, because a page that never stays helps nobody.
 */
final class PageKeeper extends WebViewListener {

    interface NextPage {
        /** Without an address, the app opens its first page. */
        void open(String page);
    }

    private static final long ONE_MINUTE = 60_000;
    private static final int LAST_LOSS = 3;
    /** A new screen has a new keeper, so all of them count together. */
    private static final Deque<Long> LOSSES = new ArrayDeque<>();

    private final NextPage next;

    PageKeeper(NextPage next) {
        this.next = next;
    }

    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        long now = SystemClock.elapsedRealtime();
        LOSSES.removeIf(time -> now - time > ONE_MINUTE);
        LOSSES.add(now);
        Logger.warn("Tabiki", "Android ended the page, loss " + LOSSES.size() + " within a minute.");
        if (LOSSES.size() >= LAST_LOSS) return false;
        next.open(LOSSES.size() == 1 ? pageOf(view) : null);
        return true;
    }

    private static String pageOf(WebView view) {
        String page = view.getUrl();
        if (page == null) return null;
        String path = Uri.parse(page).getPath();
        return path == null || path.length() <= 1 ? null : page;
    }
}
