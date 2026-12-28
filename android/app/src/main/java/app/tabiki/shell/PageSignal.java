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
    private final Handler main = new Handler(Looper.getMainLooper());
    private ConnectivityManager networks;
    private WebView page;

    // Read the current network on the page thread. A switch from Wi-Fi to mobile
    // data can finish before the page hears about the old network.
    private final NetworkCallback changes = new NetworkCallback() {
        @Override
        public void onAvailable(Network network) {
            main.post(PageSignal.this::refresh);
        }

        @Override
        public void onLost(Network network) {
            main.post(PageSignal.this::refresh);
        }
    };

    @Override
    public void onPageStarted(WebView view) {
        if (page == null) {
            networks = view.getContext().getSystemService(ConnectivityManager.class);
            networks.registerDefaultNetworkCallback(changes);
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
        page = null;
    }
}
