package com.kazulabs.jottermem;

import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;
import java.util.concurrent.*;
import org.json.*;

public final class MainActivity extends Activity {
    private final ExecutorService jobs = Executors.newSingleThreadExecutor();
    private static final int RW = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private WebView page;
    private Vault vault;
    private int picking;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        vault = new Vault(getNoBackupFilesDir());
        page = new WebView(this);
        page.getSettings().setJavaScriptEnabled(true);
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        page.getSettings().setBlockNetworkLoads(true);
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }
        });
        page.addJavascriptInterface(new Bridge(), "Jotter");
        setContentView(page);
        if (Build.VERSION.SDK_INT >= 35) {
            page.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        if (state == null) receive(getIntent());
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(getAssets().open("index.html"), "UTF-8"))) {
            String html = reader.lines().collect(java.util.stream.Collectors.joining("\n"));
            page.loadDataWithBaseURL("https://jottermem.invalid/", html, "text/html", "UTF-8", null);
        } catch (IOException e) { throw new IllegalStateException(e); }
    }

    private void receive(Intent intent) {
        if (!Intent.ACTION_SEND.equals(intent.getAction()) || !"text/plain".equals(intent.getType())) return;
        CharSequence content = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (content == null || content.length() > 10000 || content.toString().trim().isEmpty()) {
            message("Share 1–10,000 characters of text.");
            return;
        }
        String text = content.toString();
        jobs.execute(() -> {
            try { vault.receive(text); resumePage(); }
            catch (Exception e) { message("Couldn’t save the shared text."); }
        });
    }

    private void message(String text) {
        runOnUiThread(() -> Toast.makeText(this, text, Toast.LENGTH_LONG).show());
    }

    @Override public void onNewIntent(Intent intent) { super.onNewIntent(intent); receive(intent); }
    @Override protected void onResume() { super.onResume(); resumePage(); }
    private void resumePage() {
        page.post(() -> page.evaluateJavascript("window.resumeApp?.()", null));
    }

    private void reply(int id, Object result, String error) {
        JSONArray args = new JSONArray().put(id).put(result).put(error);
        String js = "window.receive(..." + args + ")";
        page.post(() -> page.evaluateJavascript(js, null));
    }

    private final class Bridge {
        @JavascriptInterface public void send(String request) {
            jobs.execute(() -> {
                int id = 0;
                String action = "";
                try {
                    JSONObject msg = new JSONObject(request);
                    id = msg.getInt("id");
                    action = msg.getString("action");
                    JSONObject value = msg.getJSONObject("value");
                    if (action.equals("pick")) {
                        final int ticket = id;
                        runOnUiThread(() -> {
                            picking = ticket;
                            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                                .addFlags(RW | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), 1);
                        });
                    } else reply(id, execute(action, value), null);
                } catch (Exception e) {
                    reply(id, null, action.equals("save") || action.equals("load") ?
                        "Cannot access local memories. Unlock your device and reopen the app." :
                        "Cannot access this item. Check permissions and try again.");
                }
            });
        }
    }

    private Object execute(String action, JSONObject args) throws Exception {
        switch (action) {
            case "load": return vault.load("library");
            case "save": vault.save("library", args.getString("json")); return null;
            case "inbox": return vault.inbox();
            case "dismiss": vault.dismiss(args.getString("id")); return null;
            case "copy":
                ClipData clip = ClipData.newPlainText("Jottermem", args.getString("text"));
                PersistableBundle flags = new PersistableBundle();
                flags.putBoolean("android.content.extra.IS_SENSITIVE", true);
                clip.getDescription().setExtras(flags);
                getSystemService(ClipboardManager.class).setPrimaryClip(clip);
                return null;
            case "release":
                getContentResolver().releasePersistableUriPermission(Uri.parse(args.getString("folder")), RW);
                return null;
            default:
                SyncFolder folder = new SyncFolder(getContentResolver(), Uri.parse(args.getString("folder")));
                switch (action) {
                    case "list": return folder.list();
                    case "read": return folder.read(args.getString("name"));
                    case "write": folder.write(args.getString("name"), args.getString("data")); return null;
                    default: throw new IllegalArgumentException();
                }
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 1 || picking == 0) return;
        try {
            if (result == RESULT_OK && data != null && data.getData() != null) {
                getContentResolver().takePersistableUriPermission(data.getData(), RW);
                reply(picking, data.getData().toString(), null);
            } else reply(picking, null, null);
        } catch (SecurityException e) {
            reply(picking, null, "Choose a writable folder that supports persistent access.");
        }
        picking = 0;
    }

    @Override protected void onDestroy() {
        jobs.shutdown();
        page.destroy();
        super.onDestroy();
    }
}
