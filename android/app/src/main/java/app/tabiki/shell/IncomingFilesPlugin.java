package app.tabiki.shell;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Parcelable;
import android.provider.OpenableColumns;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Takes one file that another app opens with Tabiki or shares with it. It copies the file
 * at once, because the right to read it ends soon. phone-incoming.ts gets the copy.
 */
@CapacitorPlugin(name = "IncomingFiles")
public class IncomingFilesPlugin extends Plugin {

    /** Android can bring an app back with its first intent, and that file came already. */
    static final String TAKEN = "app.tabiki.taken";
    /** Tabiki keeps files of 25 MB. A larger copy only fills the phone. */
    private static final long LARGEST_COPY = 100L * 1024 * 1024;

    private final ExecutorService line = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        // The app can end while a file waits. Its copy is of no use to the next start.
        line.execute(this::deleteCopies);
        // The list of open apps starts Tabiki again with the same file, and nobody wants that.
        Intent intent = getActivity().getIntent();
        boolean isOld = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (!isOld) take(intent);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        take(intent);
    }

    private void take(Intent intent) {
        Uri source = sourceOf(intent);
        if (source == null || intent.getBooleanExtra(TAKEN, false)) return;
        intent.putExtra(TAKEN, true);
        String type = intent.getType();
        line.execute(() -> notifyListeners("file", copy(source, type), true));
    }

    @SuppressWarnings("deprecation")
    private static Uri sourceOf(Intent intent) {
        if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            return ContentResolver.SCHEME_CONTENT.equals(intent.getScheme()) ? intent.getData() : null;
        }
        if (!Intent.ACTION_SEND.equals(intent.getAction())) return null;
        Parcelable stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        return stream instanceof Uri ? (Uri) stream : null;
    }

    /**
     * Another app chooses the address, so it could name a private file of Tabiki. Only the
     * safe way between two apps counts, and never our own files.
     */
    private boolean isFromAnotherApp(Uri source) {
        String owner = source.getAuthority();
        return (
            ContentResolver.SCHEME_CONTENT.equals(source.getScheme()) &&
            owner != null &&
            !owner.contains(getContext().getPackageName())
        );
    }

    private File folder() {
        return new File(getContext().getCacheDir(), "incoming");
    }

    private JSObject copy(Uri source, String type) {
        ContentResolver phone = getContext().getContentResolver();
        JSObject file = new JSObject();
        file.put("name", "file");
        file.put("type", type != null ? type : "");
        file.put("size", 0);
        try {
            if (!isFromAnotherApp(source)) throw new IOException("This address is not allowed.");
            file.put("name", nameOf(phone, source));
            // An app can share a photo as "image/*", and only the phone knows the real type.
            boolean isExact = type != null && !type.contains("*");
            if (!isExact && phone.getType(source) != null) file.put("type", phone.getType(source));
            if (!folder().isDirectory() && !folder().mkdirs()) throw new IOException("The folder does not open.");
            File copy = new File(folder(), UUID.randomUUID().toString());
            file.put("size", copyBytes(phone, source, copy));
            file.put("address", Uri.fromFile(copy).toString());
        } catch (IOException | RuntimeException error) {
            Logger.error("[incoming] The file did not arrive.", error);
        }
        return file;
    }

    private static long copyBytes(ContentResolver phone, Uri source, File copy) throws IOException {
        long size = 0;
        try (InputStream in = phone.openInputStream(source); FileOutputStream out = new FileOutputStream(copy)) {
            if (in == null) throw new IOException("The other app gives no file.");
            byte[] piece = new byte[64 * 1024];
            for (int length = in.read(piece); length >= 0; length = in.read(piece)) {
                size += length;
                if (size > LARGEST_COPY) throw new IOException("The file is too large.");
                out.write(piece, 0, length);
            }
        }
        return size;
    }

    private static String nameOf(ContentResolver phone, Uri source) {
        String[] columns = { OpenableColumns.DISPLAY_NAME };
        try (Cursor row = phone.query(source, columns, null, null, null)) {
            if (row != null && row.moveToFirst() && row.getString(0) != null) return row.getString(0);
        }
        return "file";
    }

    private void deleteCopies() {
        File[] copies = folder().listFiles();
        if (copies != null) for (File copy : copies) copy.delete();
    }

    /** Another file can arrive at the same moment, so this deletes only the named copy. */
    @PluginMethod
    public void clear(PluginCall call) {
        String name = Uri.parse(call.getString("address", "")).getLastPathSegment();
        line.execute(() -> {
            if (name != null) new File(folder(), new File(name).getName()).delete();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        line.shutdown();
    }
}
