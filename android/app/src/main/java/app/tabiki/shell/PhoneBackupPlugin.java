package app.tabiki.shell;

import android.app.KeyguardManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/** Tells the page what this phone does with a copy of the trips. phone-backup.ts uses it. */
@CapacitorPlugin(name = "PhoneBackup")
public class PhoneBackupPlugin extends Plugin {

    @PluginMethod
    public void state(PluginCall call) {
        JSObject answer = new JSObject();
        answer.put("wasRestored", TripBackupAgent.restoredMark(getContext()).exists());
        answer.put("copy", copy());
        call.resolve(answer);
    }

    /** The person read the words about the restored trips. */
    @PluginMethod
    public void forgetRestore(PluginCall call) {
        File mark = TripBackupAgent.restoredMark(getContext());
        if (mark.exists() && !mark.delete()) call.reject("The mark is still there.");
        else call.resolve();
    }

    /** Android tells no app if the person switched its backup on. An old value for it is often wrong. */
    private String copy() {
        // Android 8 cannot encrypt a copy, so the manifest allows none there.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return "old-phone";
        KeyguardManager lock = getContext().getSystemService(KeyguardManager.class);
        return lock.isDeviceSecure() ? "possible" : "no-lock";
    }
}
