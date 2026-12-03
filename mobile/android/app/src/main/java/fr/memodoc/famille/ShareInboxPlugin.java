package fr.memodoc.famille;

import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

// Fichiers reçus par « Partager » (PDF, photos), gardés jusqu'à ce que l'appli web les prenne.
@CapacitorPlugin(name = "ShareInbox")
public class ShareInboxPlugin extends Plugin {
    private static final int MAX_BYTES = 40 * 1024 * 1024;
    private static final List<JSObject> pending = new ArrayList<>();

    static boolean capture(Context ctx, Intent intent) {
        if (intent == null) return false;
        String action = intent.getAction();
        List<Uri> uris = new ArrayList<>();
        try {
            if (Intent.ACTION_SEND.equals(action)) {
                Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (u != null) uris.add(u);
            } else if (Intent.ACTION_SEND_MULTIPLE.equals(action)) {
                ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (list != null) uris.addAll(list);
            } else return false;
        } catch (Exception e) { return false; }
        boolean any = false;
        for (Uri u : uris) {
            JSObject f = read(ctx, u);
            if (f != null) { synchronized (pending) { pending.add(f); } any = true; }
        }
        // Ne pas retraiter le même partage si l'activité est recréée.
        intent.setAction(Intent.ACTION_MAIN);
        return any;
    }

    private static JSObject read(Context ctx, Uri uri) {
        String name = "document";
        try (Cursor c = ctx.getContentResolver().query(uri, null, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int i = c.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (i >= 0 && c.getString(i) != null) name = c.getString(i);
            }
        } catch (Exception ignored) {}
        String type = ctx.getContentResolver().getType(uri);
        if (type == null) type = name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg";
        try (InputStream in = ctx.getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int n, total = 0;
            while ((n = in.read(buf)) > 0) {
                total += n;
                if (total > MAX_BYTES) return null;
                out.write(buf, 0, n);
            }
            JSObject f = new JSObject();
            f.put("name", name);
            f.put("type", type);
            f.put("data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
            return f;
        } catch (Exception e) { return null; }
    }

    @PluginMethod
    public void take(PluginCall call) {
        JSArray arr = new JSArray();
        synchronized (pending) { for (JSObject f : pending) arr.put(f); pending.clear(); }
        JSObject ret = new JSObject();
        ret.put("files", arr);
        call.resolve(ret);
    }
}
