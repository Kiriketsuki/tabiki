package dev.tetsuhiro.windows;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;

/** Opens an address in a plain WebView. JavaScript is on, or the page says nothing. */
public final class Main extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WebView web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        String url = getIntent().getStringExtra("storage");
        // A WebView has no localStorage before its app asks for it.
        web.getSettings().setDomStorageEnabled(url != null);
        setContentView(web);
        web.loadUrl(url != null ? url : getIntent().getStringExtra("plain"));
    }
}
