package app.tabiki.shell;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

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
        registerPlugin(PageColorPlugin.class);
        registerPlugin(TripDatabasePlugin.class);
        registerPlugin(TripFilesPlugin.class);
        registerPlugin(PhoneBackupPlugin.class);
        if (savedInstanceState != null) getIntent().putExtra(IncomingFilesPlugin.TAKEN, true);
        bridgeBuilder.addWebViewListener(signal);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // A phone without a web view shows an error page and has no bridge.
        if (getBridge() == null) return;
        // The web view is white until the page paints. So the paper behind it must show.
        getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        getBridge().addWebViewListener(new PageKeeper(this::openAgain));
        String page = lostPage;
        lostPage = null;
        if (page != null) getBridge().getWebView().loadUrl(page);
    }

    @Override
    public void onResume() {
        super.onResume();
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
