package app.tabiki.shell;

import android.net.ConnectivityManager;
import android.net.ConnectivityManager.NetworkCallback;
import android.net.Network;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;
import com.getcapacitor.WebViewListener;

/**
 * The web view can miss the loss of the last network as it starts. Once we call
 * setNetworkAvailable, Chromium leaves later changes to us too.
 */
final class PageSignal extends WebViewListener {
    // Android can report the loss of Wi-Fi just before it names mobile data.
    private static final int HANDOVER_MS = 3_000;
    private final Handler main = new Handler(Looper.getMainLooper());
    private ConnectivityManager networks;
    private WebView page;
    private final Runnable noSignal = () -> {
        if (page != null) page.setNetworkAvailable(false);
    };

    // Android can still return the lost network from getActiveNetwork after
    // onLost. Use the change itself and let onAvailable report a replacement.
    private final NetworkCallback changes = new NetworkCallback() {
        @Override
        public void onAvailable(Network network) {
            main.removeCallbacks(noSignal);
            if (page != null) page.setNetworkAvailable(true);
        }

        @Override
        public void onLost(Network network) {
            if (page != null) main.postDelayed(noSignal, HANDOVER_MS);
        }
    };

    @Override
    public void onPageStarted(WebView view) {
        if (page == null) {
            networks = view.getContext().getSystemService(ConnectivityManager.class);
            networks.registerDefaultNetworkCallback(changes, main);
        }
        page = view;
        refresh();
    }

    void refresh() {
        if (page != null) page.setNetworkAvailable(networks.getActiveNetwork() != null);
    }

    void close() {
        if (page == null) return;
        networks.unregisterNetworkCallback(changes);
        main.removeCallbacks(noSignal);
        page = null;
    }
}
