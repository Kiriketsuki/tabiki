package app.tabiki.shell;

import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {

    /**
     * The address of the page that Android ended. It stands here and not in the saved state,
     * because Android saves a screen in the background before its page goes.
     */
    private static String lostPage;
    private final PageSignal signal = new PageSignal();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(IncomingFilesPlugin.class);
        registerPlugin(IncomingLinksPlugin.class);
        registerPlugin(PageColorPlugin.class);
        registerPlugin(TripDatabasePlugin.class);
        registerPlugin(TripFilesPlugin.class);
        registerPlugin(PhoneBackupPlugin.class);
        if (savedInstanceState != null) getIntent().putExtra(IncomingFilesPlugin.TAKEN, true);
        bridgeBuilder.addWebViewListener(signal);
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false);
        EdgeToEdge.enable(this);
        // A phone without a web view shows an error page and has no bridge.
        if (getBridge() == null) return;
        // The web view is white until the page paints. So the paper behind it must show.
        getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        var plugin = getBridge().getPlugin("TripFiles");
        TripFilesPlugin tickets = plugin != null && plugin.getInstance() instanceof TripFilesPlugin files ? files : null;
        // An older web view can close the picker without a change or cancel event.
        // Tell the page so it can remove the photo that Capacitor made before the tap.
        getBridge().getWebView().setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> reply, FileChooserParams options) {
                ValueCallback<Uri[]> answer = files -> {
                    if (files == null || files.length == 0) getBridge().triggerWindowJSEvent("tabikiFileCancelled");
                    reply.onReceiveValue(files);
                };
                if (!options.isCaptureEnabled() || tickets == null) {
                    return super.onShowFileChooser(view, answer, options);
                }
                tickets.beforeCamera(() -> {
                    if (!super.onShowFileChooser(view, answer, options)) answer.onReceiveValue(null);
                }, () -> reply.onReceiveValue(null));
                return true;
            }
        });
        getBridge().addWebViewListener(new PageKeeper(this::openAgain));
        // Capacitor installs its list of page listeners after it loads the plugins.
        if (tickets != null) tickets.watchPage();
        String page = lostPage;
        lostPage = null;
        if (page != null) getBridge().getWebView().loadUrl(page);
    }

    // An older phone has no separate switch for its list of open apps.
    @Override
    public void onPause() {
        if (Build.VERSION.SDK_INT < 33) getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (Build.VERSION.SDK_INT < 33) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        signal.refresh();
    }

    @Override
    public void onDestroy() {
        signal.close();
        super.onDestroy();
    }

    /** Android allows nothing with a lost web view, so a new screen brings a new one. */
    private void openAgain(String page) {
        signal.close();
        lostPage = page;
        recreate();
    }
}
