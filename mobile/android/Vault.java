package com.kazulabs.jottermem;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.UUID;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** Keep the phone copy, pairing code and pending shares private to this installation. */
final class Vault {
    private static final String ALIAS = "jottermem.v1";
    private final File root;

    Vault(File root) { this.root = root; }

    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return generator.generateKey();
    }

    void save(String name, String text) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        byte[] data = cipher.doFinal(text.getBytes(StandardCharsets.UTF_8));
        AtomicFile file = new AtomicFile(new File(root, name));
        FileOutputStream out = file.startWrite();
        try {
            out.write(cipher.getIV());
            out.write(data);
            file.finishWrite(out);
        } catch (Exception error) {
            file.failWrite(out);
            throw error;
        }
    }

    String load(String name) throws Exception {
        AtomicFile file = new AtomicFile(new File(root, name));
        if (!file.getBaseFile().exists()) return null;
        byte[] bytes = file.readFully();
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, bytes, 0, 12));
        cipher.updateAAD(name.getBytes(StandardCharsets.UTF_8));
        return new String(cipher.doFinal(bytes, 12, bytes.length - 12), StandardCharsets.UTF_8);
    }

    void receive(String text) throws Exception {
        save("share-" + UUID.randomUUID(), text);
    }

    JSONObject inbox() throws Exception {
        for (String name : root.list()) {
            if (name.matches("share-[a-f0-9-]{36}"))
                return new JSONObject().put("id", name).put("text", load(name));
        }
        return null;
    }

    void dismiss(String name) {
        if (name.matches("share-[a-f0-9-]{36}")) new AtomicFile(new File(root, name)).delete();
    }
}
