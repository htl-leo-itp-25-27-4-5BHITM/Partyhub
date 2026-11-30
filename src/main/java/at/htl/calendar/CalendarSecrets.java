package at.htl.calendar;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

final class CalendarSecrets {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder DECODER = Base64.getUrlDecoder();
    private static final int NONCE_LENGTH = 12;

    private CalendarSecrets() {}

    static String randomValue() {
        return ENCODER.encodeToString(RANDOM.generateSeed(32));
    }

    static byte[] sha256(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static String challenge(String value) {
        return ENCODER.encodeToString(sha256(value));
    }

    static SecretKeySpec key(String value) {
        byte[] bytes = Base64.getDecoder().decode(value);
        if (bytes.length != 32) {
            throw new IllegalArgumentException("Calendar encryption key must decode to 32 bytes");
        }
        return new SecretKeySpec(bytes, "AES");
    }

    static String encrypt(SecretKeySpec key, long userId, String token) {
        byte[] nonce = RANDOM.generateSeed(NONCE_LENGTH);
        byte[] encrypted = crypt(Cipher.ENCRYPT_MODE, key, userId, nonce, token.getBytes(StandardCharsets.UTF_8));
        return ENCODER.encodeToString(ByteBuffer.allocate(nonce.length + encrypted.length)
                .put(nonce).put(encrypted).array());
    }

    static String decrypt(SecretKeySpec key, long userId, String encoded) {
        ByteBuffer data = ByteBuffer.wrap(DECODER.decode(encoded));
        byte[] nonce = new byte[NONCE_LENGTH];
        data.get(nonce);
        byte[] encrypted = new byte[data.remaining()];
        data.get(encrypted);
        return new String(crypt(Cipher.DECRYPT_MODE, key, userId, nonce, encrypted), StandardCharsets.UTF_8);
    }

    private static byte[] crypt(int mode, SecretKeySpec key, long userId, byte[] nonce, byte[] input) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(mode, key, new GCMParameterSpec(128, nonce));
            cipher.updateAAD(ByteBuffer.allocate(Long.BYTES).putLong(userId).array());
            return cipher.doFinal(input);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Calendar token encryption failed", e);
        }
    }
}
