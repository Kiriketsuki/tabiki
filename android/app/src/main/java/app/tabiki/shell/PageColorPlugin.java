package app.tabiki.shell;

import android.content.res.Configuration;
import android.graphics.Color;
import android.view.View;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The colour behind the clock and behind the line at the bottom. An older web view
 * does not reach there, so the page cannot paint it.
 */
@CapacitorPlugin(name = "PageColor")
public class PageColorPlugin extends Plugin {

    private Integer color;

    @PluginMethod
    public void set(PluginCall call) {
        try {
            color = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException error) {
            call.reject("This is not a colour.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            paint();
            call.resolve();
        });
    }

    private void paint() {
        if (color != null) getActivity().getWindow().getDecorView().setBackgroundColor(color);
    }

    /** Capacitor sets its own colour one step after this event, so ours comes two steps after it. */
    @Override
    protected void handleOnConfigurationChanged(Configuration configuration) {
        View view = getActivity().getWindow().getDecorView();
        view.post(() -> view.post(this::paint));
    }
}
