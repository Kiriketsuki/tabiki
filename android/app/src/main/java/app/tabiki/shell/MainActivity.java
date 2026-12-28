package app.tabiki.shell;

import android.graphics.Color;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(IncomingFilesPlugin.class);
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
    }
}
