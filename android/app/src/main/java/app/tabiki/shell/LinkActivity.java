package app.tabiki.shell;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/**
 * Android keeps the first intent of a task even after a call to setIntent.
 * Start the normal task with a clean intent. Only memory carries the link.
 */
public final class LinkActivity extends Activity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent entry = getIntent();
        Uri link = entry.getData();
        boolean fromHistory = (entry.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (!fromHistory && Intent.ACTION_VIEW.equals(entry.getAction()) && link != null) {
            // App Links declare both schemes. No request ever goes to this address.
            if ("http".equals(link.getScheme())) link = link.buildUpon().scheme("https").build();
            IncomingLinksPlugin.waitForPage(link.toString());
            startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        finish();
    }
}
