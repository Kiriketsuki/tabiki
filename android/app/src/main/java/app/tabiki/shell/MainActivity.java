package app.tabiki.shell;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static final String LOST_PAGE = "lost-page";

    private String lostPage;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PageColorPlugin.class);
        registerPlugin(TripDatabasePlugin.class);
        registerPlugin(TripFilesPlugin.class);
        registerPlugin(PhoneBackupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // A phone without a web view shows an error page and has no bridge.
        if (getBridge() == null) return;
        // The web view is white until the page paints. So the paper behind it must show.
        getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
        getBridge().addWebViewListener(new PageKeeper(this::openAgain));
        String page = savedInstanceState != null ? savedInstanceState.getString(LOST_PAGE) : null;
        if (page != null) getBridge().getWebView().loadUrl(page);
    }

    /** Android allows nothing with a lost web view, so a new screen brings a new one. */
    private void openAgain(String page) {
        lostPage = page;
        recreate();
    }

    @Override
    public void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (lostPage != null) outState.putString(LOST_PAGE, lostPage);
    }
}
