package app.tabiki.shell;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.util.Base64;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.Callable;

/**
 * The attached files of the bookings. A file gets its name only when all of it is on
 * the disk, so a row of the database never names half a file. phone-files.ts uses it.
 */
@CapacitorPlugin(name = "TripFiles")
public class TripFilesPlugin extends Plugin {

    private static final ScreenLock FILES = new ScreenLock();
    private final WorkLine line = new WorkLine();
    private ScreenLock.Screen screen;
    private DocumentExport exports;

    private void inLine(PluginCall call, Callable<JSObject> work) {
        submit(call, () -> screen.use(work));
    }

    /** Answer the page only after the worker has let go of the files. */
    private void submit(PluginCall call, Callable<JSObject> work) {
        line.execute(() -> {
            try {
                call.resolve(work.call());
            } catch (Exception error) {
                String message = error.getMessage();
                call.reject(message != null ? message : error.toString());
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    /**
     * The shell gives a page only the files of this folder and of the cache. The rules in
     * backup_rules.xml keep this folder out of a copy at Google, which has only 25 MB for
     * each app.
     */
    private File root() {
        return new File(getContext().getFilesDir(), "tickets");
    }

    /** The files without a name yet. The end of the app can leave one here. */
    private File waiting() {
        return new File(getContext().getFilesDir(), "tickets-waiting");
    }

    private static String need(PluginCall call, String name) {
        String value = call.getString(name);
        if (value == null) throw new IllegalArgumentException("The value " + name + " is missing.");
        return value;
    }

    /** One name of a folder or a file. It cannot lead out of our folder. */
    private static String nameOf(String text) {
        boolean isSafe = !text.isEmpty() && !text.equals(".") && !text.equals("..") && !text.contains("/");
        if (!isSafe) throw new IllegalArgumentException("This is not the name of a file.");
        return text;
    }

    private File fileOf(PluginCall call) {
        String[] parts = need(call, "path").split("/", -1);
        if (parts.length != 2) throw new IllegalArgumentException("A path has a booking and a file.");
        return new File(new File(root(), nameOf(parts[0])), nameOf(parts[1]));
    }

    private static void make(File folder) throws IOException {
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("The folder does not open.");
    }

    /** A new name is safe only when the folder itself is on the disk. */
    static void syncFolder(File folder) throws ErrnoException {
        FileDescriptor open = Os.open(folder.getPath(), OsConstants.O_RDONLY, 0);
        try {
            Os.fsync(open);
        } finally {
            Os.close(open);
        }
    }

    @Override
    public void load() {
        screen = FILES.open();
        line.execute(() -> screen.ifCurrent(() -> {
            deleteFolder(waiting());
            deleteFolder(reports());
            try {
                removePhotos();
            } catch (IOException ignored) {
                // A later choice and Delete all trips try again.
            }
        }));
        exports = new DocumentExport(bridge);
    }

    private File reports() {
        return new File(getContext().getCacheDir(), "tabiki-reports");
    }

    /** A reader can open the file after the chooser closes. Keep it until the next
     * share, start or deletion. A right to read one report cannot open the next. */
    @PluginMethod
    public void shareReport(PluginCall call) {
        line.execute(() -> {
            try {
                Runnable share = screen.use(() -> prepareReport(call));
                getActivity().runOnUiThread(screen.menu(line, share, () -> call.reject(WorkLine.CLOSED)));
            } catch (Exception error) {
                screen.ifCurrent(() -> deleteFolder(reports()));
                call.reject(screen.current() ? "The report file is not available." : WorkLine.CLOSED);
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    private Runnable prepareReport(PluginCall call) throws IOException {
        String text = need(call, "text");
        if (text.length() > 16384) throw new IOException();
        deleteFolder(reports());
        File folder = new File(reports(), UUID.randomUUID().toString());
        make(folder);
        File report = new File(folder, "tabiki-report.txt");
        try (FileOutputStream out = new FileOutputStream(report)) {
            out.write(text.getBytes(StandardCharsets.UTF_8));
        }
        Uri uri = FileProvider.getUriForFile(
            getContext(), getContext().getPackageName() + ".fileprovider", report);
        Intent send = new Intent(Intent.ACTION_SEND)
            .setType("text/plain")
            .putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(report.getName(), uri));
        return () -> {
            try {
                getActivity().startActivity(Intent.createChooser(send, null));
                call.resolve();
            } catch (RuntimeException error) {
                line.execute(() -> screen.ifCurrent(() -> deleteFolder(folder)));
                call.reject("The share menu did not open.");
            }
        };
    }

    /** Capacitor creates a photo outside this line. Let both screens finish cleanup first. */
    void beforeCamera(Runnable open, Runnable cancel) {
        line.execute(() -> getActivity().runOnUiThread(screen.menu(line, open, cancel)), cancel);
    }

    private void removePhotos() throws IOException {
        CameraPhotos.clear(getContext().getExternalFilesDir(Environment.DIRECTORY_PICTURES));
    }

    @PluginMethod
    public void clearCamera(PluginCall call) {
        inLine(call, () -> {
            removePhotos();
            return new JSObject();
        });
    }

    void watchPage() {
        if (exports != null) bridge.addWebViewListener(exports);
    }

    @PluginMethod
    public void beginExport(PluginCall call) { exports.begin(call); }

    @PluginMethod
    public void appendExport(PluginCall call) { exports.append(call); }

    @PluginMethod
    public void saveExport(PluginCall call) { exports.save(call); }

    @PluginMethod
    public void discardExport(PluginCall call) { exports.discard(call); }

    @PluginMethod
    public void append(PluginCall call) {
        inLine(call, () -> {
            make(waiting());
            byte[] piece = Base64.decode(need(call, "piece"), Base64.DEFAULT);
            File part = new File(waiting(), nameOf(need(call, "id")));
            try (FileOutputStream out = new FileOutputStream(part, true)) {
                out.write(piece);
                out.getFD().sync();
            }
            return new JSObject();
        });
    }

    @PluginMethod
    public void finish(PluginCall call) {
        submit(call, () -> {
            synchronized (TripRemoval.GATE) {
                return screen.use(() -> publish(call));
            }
        });
    }

    private JSObject publish(PluginCall call) throws Exception {
        TripDatabasePlugin.removal(getContext()).requireWritable();
        File part = new File(waiting(), nameOf(need(call, "id")));
        File file = fileOf(call);
        File booking = file.getParentFile();
        if (part.length() != call.getData().getLong("size")) throw new IOException("A part of the file is missing.");
        if (file.exists()) throw new IOException("A file with this name is already there.");
        make(booking);
        Os.rename(part.getPath(), file.getPath());
        syncFolder(booking);
        syncFolder(root());
        syncFolder(root().getParentFile());
        return new JSObject();
    }

    @PluginMethod
    public void discard(PluginCall call) {
        inLine(call, () -> {
            File part = new File(waiting(), nameOf(need(call, "id")));
            if (part.exists() && !part.delete()) throw new IOException("The file is still there.");
            return new JSObject();
        });
    }

    @PluginMethod
    public void find(PluginCall call) {
        inLine(call, () -> {
            File file = fileOf(call);
            JSObject answer = new JSObject();
            if (file.isFile()) {
                answer.put("address", Uri.fromFile(file).toString());
                answer.put("size", file.length());
            }
            return answer;
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        inLine(call, () -> {
            File file = fileOf(call);
            boolean isThere = file.exists();
            if (isThere && !file.delete()) throw new IOException("The file is still there.");
            JSObject answer = new JSObject();
            answer.put("found", isThere);
            return answer;
        });
    }

    @PluginMethod
    public void list(PluginCall call) {
        inLine(call, () -> {
            JSArray paths = new JSArray();
            for (File booking : ticketsIn(root())) {
                for (File file : ticketsIn(booking)) paths.put(booking.getName() + "/" + file.getName());
            }
            JSObject answer = new JSObject();
            answer.put("paths", paths);
            return answer;
        });
    }

    @PluginMethod
    public void deleteAll(PluginCall call) {
        submit(call, () -> {
            try {
                try {
                    if (!call.getBoolean("retiredOnly", false)) {
                        synchronized (TripRemoval.GATE) {
                            screen.use(this::moveAll);
                        }
                    }
                } finally {
                    screen.use(this::removeLocalFiles);
                }
                return new JSObject();
            } finally {
                // A slow document provider must never hold the ticket lock.
                screen.requireCurrent();
                exports.clear();
            }
        });
    }

    /** One new name takes all tickets away at once. The next start deletes what stays. */
    private JSObject moveAll() throws IOException, ErrnoException {
        make(waiting());
        if (root().exists()) {
            Os.rename(root().getPath(), new File(waiting(), UUID.randomUUID().toString()).getPath());
            syncFolder(waiting());
            syncFolder(root().getParentFile());
        }
        return new JSObject();
    }

    private JSObject removeLocalFiles() throws IOException {
        try {
            deleteFolder(waiting());
            if (waiting().exists()) throw new IOException("The phone kept some ticket files.");
        } finally {
            deleteFolder(reports());
            if (reports().exists()) throw new IOException("The report is still on the phone.");
        }
        return new JSObject();
    }

    /** A read fault must not look like a successful check of an empty folder. */
    private static File[] ticketsIn(File folder) throws IOException {
        if (!TripRemoval.present(folder)) return new File[0];
        File[] children = folder.listFiles();
        if (children == null) throw new IOException("The ticket folder did not open.");
        return children;
    }

    private static File[] filesIn(File folder) {
        File[] files = folder.listFiles();
        return files != null ? files : new File[0];
    }

    static void deleteFolder(File folder) {
        for (File file : filesIn(folder)) deleteFolder(file);
        folder.delete();
    }

    @Override
    protected void handleOnDestroy() {
        if (exports != null) exports.close();
        line.shutdown();
    }
}
