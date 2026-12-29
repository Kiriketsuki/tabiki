package app.tabiki.shell;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "IncomingLinks")
public final class IncomingLinksPlugin extends Plugin {
    // LinkActivity and the main activity run on the same thread.
    private static String waiting;

    static void waitForPage(String address) {
        waiting = address;
    }

    @Override
    protected void handleOnResume() {
        if (waiting == null) return;
        JSObject link = new JSObject();
        link.put("url", waiting);
        waiting = null;
        // At a cold start the first page still has to open its database.
        notifyListeners("link", link, true);
    }
}
