package app.tabiki.shell;

import android.app.backup.BackupAgent;
import android.app.backup.BackupDataInput;
import android.app.backup.BackupDataOutput;
import android.content.Context;
import android.os.ParcelFileDescriptor;
import android.util.Log;
import java.io.File;
import java.io.IOException;

/**
 * Android copies the files that `backup_rules.xml` names. This part only remembers that
 * a copy came back, so that the first screen can say it. The mark itself never goes
 * into a copy.
 */
public class TripBackupAgent extends BackupAgent {

    static File restoredMark(Context context) {
        return new File(context.getNoBackupFilesDir(), "restored");
    }

    @Override
    public void onRestoreFinished() {
        try {
            restoredMark(this).createNewFile();
        } catch (IOException error) {
            // The trips are back anyway. Only the words on the first screen are missing.
            Log.e("Tabiki", "The app cannot remember that its copy came back.", error);
        }
    }

    /** Only for copies of single values, which Tabiki does not make. */
    @Override
    public void onBackup(ParcelFileDescriptor before, BackupDataOutput data, ParcelFileDescriptor after) {}

    /** Only for copies of single values, which Tabiki does not make. */
    @Override
    public void onRestore(BackupDataInput data, int version, ParcelFileDescriptor after) {}
}
