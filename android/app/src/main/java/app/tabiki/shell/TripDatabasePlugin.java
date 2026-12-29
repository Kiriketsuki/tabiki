package app.tabiki.shell;

import android.content.Context;
import androidx.sqlite.SQLite;
import androidx.sqlite.SQLiteConnection;
import androidx.sqlite.SQLiteStatement;
import androidx.sqlite.driver.bundled.BundledSQLiteDriver;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.util.concurrent.Callable;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The database of the trips. It has one connection and one line of work, and it runs
 * each statement exactly as the pages send it. PhoneSqliteAdapter.ts holds all rules.
 */
@CapacitorPlugin(name = "TripDatabase")
public class TripDatabasePlugin extends Plugin {

    private static final String FILE = "tabiki.db";

    // Only the worker that holds DATABASE can touch the connection or its file.
    private static final ScreenLock DATABASE = new ScreenLock();
    private static SQLiteConnection connection;
    private final WorkLine line = new WorkLine();
    private ScreenLock.Screen screen;
    private boolean skipCleanup;

    @Override
    public void load() {
        screen = DATABASE.open();
        // The previous screen may still be alive. Never lend its transaction to this one.
        line.execute(() -> screen.ifCurrent(TripDatabasePlugin::closeConnection));
    }

    private void inLine(PluginCall call, Callable<JSObject> work) {
        line.execute(() -> {
            try {
                call.resolve(screen.use(work));
            } catch (Exception | LinkageError error) {
                String message = error.getMessage();
                call.reject(message != null ? message : error.toString());
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    static TripRemoval removal(Context context) {
        return new TripRemoval(context.getDatabasePath(FILE), context.getFilesDir(), context.getNoBackupFilesDir(),
            TripBackupAgent.restoredMark(context), TripFilesPlugin::syncFolder);
    }

    private interface Transition {
        JSObject run(TripRemoval removal) throws Exception;
    }

    private void transition(PluginCall call, Transition work) {
        line.execute(() -> {
            try {
                TripRemoval removal = removal(getContext());
                JSObject answer;
                synchronized (TripRemoval.GATE) {
                    answer = screen.use(() -> work.run(removal));
                }
                // Only the unique folder that we already moved. No live folder or lock here.
                if (removal.moved != null) {
                    TripFilesPlugin.deleteFolder(removal.moved);
                    if (removal.moved.exists()) answer.put("filesLeft", true);
                }
                call.resolve(answer);
            } catch (Exception | LinkageError error) {
                call.reject(screen.current() ? "The change to the database did not finish." : WorkLine.CLOSED);
            }
        }, () -> call.reject(WorkLine.CLOSED));
    }

    private File file() {
        return getContext().getDatabasePath(FILE);
    }

    /** SQLite takes back a half transaction when its connection closes. */
    private static void closeConnection() {
        SQLiteConnection old = connection;
        connection = null;
        if (old != null) old.close();
    }

    /** A page that starts again must not find the half save of the page before it. */
    @PluginMethod
    public void open(PluginCall call) {
        transition(call, removal -> {
            closeConnection();
            String check = removal.beforeOpen();
            skipCleanup |= removal.skipCleanup;
            File folder = file().getParentFile();
            if (folder != null && !folder.isDirectory() && !folder.mkdirs()) {
                throw new IllegalStateException("The folder of the database does not open.");
            }
            connection = new BundledSQLiteDriver().open(file().getPath());
            JSObject answer = new JSObject();
            if (check != null) answer.put("check", check);
            if (skipCleanup) answer.put("skipCleanup", true);
            return answer;
        });
    }

    @PluginMethod
    public void run(PluginCall call) {
        inLine(call, () -> {
            if (connection == null) throw new IllegalStateException("The database is not open.");
            String sql = call.getString("sql");
            if (sql == null) throw new IllegalArgumentException("The statement is missing.");
            JSArray values = call.getArray("values", new JSArray());
            try (SQLiteStatement statement = connection.prepare(sql)) {
                for (int index = 0; index < values.length(); index++) {
                    bind(statement, index + 1, values.get(index));
                }
                return rowsOf(statement);
            }
        });
    }

    private static JSObject answer(TripRemoval.Choice choice) {
        JSObject result = new JSObject();
        result.put("revision", choice.revision);
        result.put("generation", choice.generation);
        result.put("signInId", choice.signInId);
        return result;
    }

    @PluginMethod
    public void choices(PluginCall call) {
        transition(call, removal -> {
            try {
                if (call.getBoolean("confirm", false)) return answer(removal.confirm());
                return answer(removal.choices(call.getString("adopt")));
            } catch (TripRemoval.Full full) {
                JSObject result = new JSObject();
                result.put("full", true);
                return result;
            }
        });
    }

    @PluginMethod
    public void choose(PluginCall call) {
        transition(call, removal -> {
            try {
                return answer(removal.select(call.getString("revision"), call.getString("signInId")));
            } catch (TripRemoval.Full full) {
                JSObject result = new JSObject();
                result.put("full", true);
                return result;
            }
        });
    }

    @PluginMethod
    public void delete(PluginCall call) {
        transition(call, removal -> {
            JSObject answer = new JSObject();
            try {
                if (!removal.delete(call.getString("revision"), call.getBoolean("signOut", false),
                        TripDatabasePlugin::closeConnection)) answer.put("filesLeft", true);
            } catch (TripRemoval.Full full) {
                answer.put("full", true);
            }
            return answer;
        });
    }

    @PluginMethod
    public void checked(PluginCall call) {
        transition(call, removal -> {
            removal.checked(call.getString("id"));
            return new JSObject();
        });
    }

    private static void bind(SQLiteStatement statement, int place, Object value) {
        if (value == JSONObject.NULL) statement.bindNull(place);
        else if (value instanceof String) statement.bindText(place, (String) value);
        else if (value instanceof Integer || value instanceof Long) {
            statement.bindLong(place, ((Number) value).longValue());
        } else if (value instanceof Number) statement.bindDouble(place, ((Number) value).doubleValue());
        else throw new IllegalArgumentException("Value " + place + " has a wrong type.");
    }

    private static JSObject rowsOf(SQLiteStatement statement) throws JSONException {
        JSArray columns = new JSArray();
        int count = statement.getColumnCount();
        for (int index = 0; index < count; index++) columns.put(statement.getColumnName(index));

        JSArray rows = new JSArray();
        while (statement.step()) {
            JSArray row = new JSArray();
            for (int index = 0; index < count; index++) row.put(valueOf(statement, index));
            rows.put(row);
        }
        JSObject result = new JSObject();
        result.put("columns", columns);
        result.put("rows", rows);
        return result;
    }

    private static Object valueOf(SQLiteStatement statement, int index) throws JSONException {
        switch (statement.getColumnType(index)) {
            case SQLite.SQLITE_DATA_NULL:
                return JSONObject.NULL;
            case SQLite.SQLITE_DATA_INTEGER:
                return statement.getLong(index);
            case SQLite.SQLITE_DATA_FLOAT:
                return statement.getDouble(index);
            case SQLite.SQLITE_DATA_TEXT:
                return statement.getText(index);
            default:
                throw new JSONException("Column " + index + " holds bytes, which no table of Tabiki has.");
        }
    }

    /** A newer screen closes the old connection itself, before its first call. */
    @Override
    protected void handleOnDestroy() {
        line.finish(() -> screen.ifCurrent(TripDatabasePlugin::closeConnection));
    }
}
