package com.kazulabs.jottermem;

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.Base64;
import java.io.*;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONArray;

/** Only ciphertext crosses the Storage Access Framework boundary. */
final class SyncFolder {
    private static final int LIMIT = 8 * 1024 * 1024;
    private final ContentResolver resolver;
    private final Uri root;
    private final Map<String, Uri> files = new HashMap<>();

    SyncFolder(ContentResolver resolver, Uri tree) throws IOException {
        this.resolver = resolver;
        String id = DocumentsContract.getTreeDocumentId(tree);
        root = DocumentsContract.buildDocumentUriUsingTree(tree, id);
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, id);
        String[] fields = {Document.COLUMN_DISPLAY_NAME, Document.COLUMN_DOCUMENT_ID};
        try (Cursor cursor = resolver.query(children, fields, null, null, null)) {
            if (cursor == null || cursor.getExtras().getBoolean(DocumentsContract.EXTRA_LOADING))
                throw new IOException();
            while (cursor.moveToNext()) {
                String name = cursor.getString(0);
                if (name == null || !name.matches("jottermem-[a-f0-9-]{36}\\.jms")) continue;
                Uri file = DocumentsContract.buildDocumentUriUsingTree(tree, cursor.getString(1));
                if (files.put(name, file) != null) throw new IOException();
            }
        }
    }

    JSONArray list() { return new JSONArray(files.keySet()); }

    String read(String name) throws IOException {
        try (InputStream in = resolver.openInputStream(files.get(name))) {
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            byte[] buffer = new byte[32768];
            int n;
            while ((n = in.read(buffer)) != -1) {
                if (data.size() + n > LIMIT) throw new IOException();
                data.write(buffer, 0, n);
            }
            return Base64.encodeToString(data.toByteArray(), Base64.NO_WRAP);
        }
    }

    void write(String name, String data) throws IOException {
        byte[] bytes = Base64.decode(data, Base64.NO_WRAP);
        if (!name.matches("jottermem-[a-f0-9-]{36}\\.jms") || bytes.length > LIMIT)
            throw new IOException();
        Uri file = files.get(name);
        if (file == null) {
            file = DocumentsContract.createDocument(resolver, root, "application/octet-stream", name);
            if (file == null) throw new IOException();
            files.put(name, file);
        }
        // Providers may implement "w" as append. Require truncating writes.
        try (OutputStream out = resolver.openOutputStream(file, "wt")) {
            out.write(bytes);
        }
        if (!data.equals(read(name))) throw new IOException();
    }
}
