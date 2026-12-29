package app.tabiki.shell;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.webkit.WebView;
import android.widget.Toast;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.Bridge;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.WebViewListener;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.UUID;

/** Each step runs on the file worker. Waiting for the picker holds no lock. */
final class DocumentExport extends WebViewListener {
    private final Activity activity;
    private final ContentResolver files;
    private final ExportLine line = new ExportLine();
    private final ActivityResultLauncher<Intent> picker;
    private final File folder;
    private final File destination;
    private String id;
    private File part;
    private long size;
    private Intent intent;
    private volatile PluginCall pending;
    private boolean warnedOnRestart;

    DocumentExport(Bridge bridge) {
        activity = bridge.getActivity();
        files = activity.getContentResolver();
        folder = new File(activity.getCacheDir(), "tabiki-exports");
        destination = new File(folder, "destination");
        // Register on every start. A new activity can receive the old picker result.
        picker = bridge.registerForActivityResult(new ActivityResultContracts.StartActivityForResult(),
            result -> line.execute(() -> answer(result)));
        line.execute(this::restart);
    }

    /** A reload ends the page that was sending the pieces. A system dialog still owns its copy. */
    @Override
    public void onPageStarted(WebView view) {
        line.execute(() -> {
            if (id == null || pending != null) return;
            try {
                clearCopy();
            } catch (IOException ignored) {
                warn(CLEANUP);
            }
        });
    }

    private final class Document implements ExportCopy.Document {
        final Uri uri;

        Document(Uri uri) {
            this.uri = uri;
        }

        public OutputStream open() throws IOException {
            // Record only the unfinished write. Do not keep a permission for this address.
            try (FileOutputStream file = new FileOutputStream(destination);
                 DataOutputStream marker = new DataOutputStream(file)) {
                marker.writeUTF(uri.toString());
                marker.flush();
                file.getFD().sync();
            }
            OutputStream out = files.openOutputStream(uri, "wt");
            if (out == null) throw new IOException();
            return out;
        }

        public long size() throws IOException {
            try (ParcelFileDescriptor file = files.openFileDescriptor(uri, "r")) {
                return file == null ? -1 : file.getStatSize();
            }
        }

        public InputStream read() throws IOException {
            InputStream input = files.openInputStream(uri);
            if (input == null) throw new IOException();
            return input;
        }

        public boolean delete() {
            if (!line.current()) return false;
            try {
                return DocumentsContract.deleteDocument(files, uri);
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    private void warn(String message) {
        activity.runOnUiThread(() -> Toast.makeText(activity, message, Toast.LENGTH_LONG).show());
    }

    private static final String INTERRUPTED = "Tabiki closed. The save did not finish. Please save the file again.";
    private static final String CHECK_FOLDER = "Tabiki closed during a save. The file may be incomplete. Check the folder.";
    private static final String CLEANUP = "Tabiki could not remove its private copy. Open the app again to retry.";

    private static void delete(File file) throws IOException {
        if (file.isDirectory()) {
            File[] contents = file.listFiles();
            if (contents == null) throw new IOException();
            for (File child : contents) delete(child);
        }
        if (!file.delete() && file.exists()) throw new IOException();
    }

    void close() {
        line.shutdown();
    }

    void clear() throws IOException {
        line.clear(() -> {
            reset();
            delete(folder);
        });
    }

    private void reset() {
        id = null;
        part = null;
        intent = null;
        PluginCall call = pending;
        pending = null;
        if (call != null) call.reject("The save stopped.");
    }

    /** A single save removes only its own folder and the note from its write. */
    private void clearCopy() throws IOException {
        File own = new File(folder, id);
        reset();
        delete(own);
        delete(destination);
        if (!folder.delete() && folder.exists()) throw new IOException();
    }

    /** A person can replace the file while the app is closed. Keep anything with data. */
    private void restart() {
        if (!folder.exists()) return;
        String message = INTERRUPTED;
        if (destination.isFile()) {
            try (DataInputStream input = new DataInputStream(new FileInputStream(destination))) {
                Uri uri = Uri.parse(input.readUTF());
                if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) throw new IOException();
                if (!ExportCopy.removeEmpty(new Document(uri))) message = CHECK_FOLDER;
            } catch (Exception ignored) {
                message = CHECK_FOLDER;
            }
        }
        try {
            delete(folder);
        } catch (IOException ignored) {
            message = CLEANUP;
        }
        warn(message);
        warnedOnRestart = true;
    }

    private boolean owns(PluginCall call) {
        return id != null && id.equals(call.getString("id"));
    }

    void begin(PluginCall call) {
        line.execute(() -> {
            try {
                if (id != null) throw new IOException();
                String next = UUID.fromString(call.getString("id")).toString();
                String name = call.getString("name");
                String type = call.getString("type");
                long length = call.getData().getLong("size");
                if (length < 0 || name == null || name.isEmpty() || name.equals(".") || name.contains("..")
                    || name.contains("/") || name.contains("\\") || name.chars().anyMatch(Character::isISOControl)
                    || type == null || !type.matches("[a-zA-Z0-9.+_-]+/[a-zA-Z0-9.+_-]+")) throw new IOException();
                if (activity.getCacheDir().getUsableSpace() / 2 < length) {
                    call.reject("Free some space.", "NO_SPACE");
                    return;
                }
                try {
                    if (folder.exists()) delete(folder);
                } catch (IOException ignored) {
                    call.reject(CLEANUP, "CLEANUP");
                    return;
                }
                id = next;
                size = length;
                File privateFolder = new File(folder, id);
                if (!privateFolder.mkdirs()) throw new IOException();
                part = new File(privateFolder, "file");
                intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(type).putExtra(Intent.EXTRA_TITLE, name);
                call.resolve();
            } catch (Exception ignored) {
                call.reject("The save could not start.");
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    void append(PluginCall call) {
        line.execute(() -> {
            try {
                if (!owns(call) || pending != null) throw new IOException();
                byte[] bytes = Base64.decode(call.getString("piece"), Base64.DEFAULT);
                if (part.length() + bytes.length > size) throw new IOException();
                try (FileOutputStream output = new FileOutputStream(part, true)) {
                    output.write(bytes);
                }
                call.resolve();
            } catch (Exception ignored) {
                call.reject("The copy failed.", spaceError());
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    private String spaceError() {
        return activity.getCacheDir().getUsableSpace() < size ? "NO_SPACE" : "SAVE_FAILED";
    }

    void save(PluginCall call) {
        line.execute(() -> {
            try {
                if (!owns(call) || pending != null || !part.isFile() || part.length() != size) throw new IOException();
                try (FileOutputStream output = new FileOutputStream(part, true)) {
                    output.getFD().sync();
                }
                if (part.getUsableSpace() < size) {
                    call.reject("Free some space.", "NO_SPACE");
                    return;
                }
                pending = call;
                Intent request = intent;
                activity.runOnUiThread(() -> {
                    if (pending != call) return;
                    if (!line.current()) {
                        call.reject(WorkLine.CLOSED);
                        return;
                    }
                    try {
                        picker.launch(request);
                    } catch (RuntimeException ignored) {
                        line.execute(() -> complete(null, "SAVE_FAILED"));
                    }
                });
            } catch (Exception ignored) {
                call.reject("The copy failed.", spaceError());
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    void discard(PluginCall call) {
        line.execute(() -> {
            try {
                // A second save must leave the first one alone.
                if (owns(call) && pending == null) clearCopy();
                call.resolve();
            } catch (IOException ignored) {
                call.reject(CLEANUP, "CLEANUP");
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    private void answer(ActivityResult result) {
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            complete("cancelled", null);
            return;
        }
        if (result.getResultCode() != Activity.RESULT_OK || uri == null ||
            !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) {
            complete(null, "SAVE_FAILED");
            return;
        }
        Document document = new Document(uri);
        if (pending == null) {
            // Android created a new document for a page that no longer exists.
            if (!ExportCopy.removeEmpty(document)) warn(CHECK_FOLDER);
            // A full phone may have removed the cache before the restart.
            else if (!warnedOnRestart) warn(INTERRUPTED);
            return;
        }
        try {
            ExportCopy.write(() -> new FileInputStream(part), size, document);
            complete("saved", null);
        } catch (ExportCopy.NeedsNewName ignored) {
            complete(null, "NEW_NAME");
        } catch (ExportCopy.LeftBehind ignored) {
            if (!line.current()) warn(CHECK_FOLDER);
            complete(null, "INCOMPLETE");
        } catch (Exception ignored) {
            complete(null, spaceError());
        }
    }

    private void complete(String result, String error) {
        PluginCall call = pending;
        if (call == null) return;
        pending = null;
        try {
            clearCopy();
        } catch (IOException ignored) {
            if (error == null) error = "CLEANUP";
            else warn(CLEANUP);
        }
        if (error != null) call.reject("The save failed.", error);
        else {
            JSObject reply = new JSObject();
            reply.put("result", result);
            call.resolve(reply);
        }
    }
}
