package at.htl.user;

import jakarta.persistence.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.Instant;
import java.util.HexFormat;

@Entity
@Table(name = "account_deletion")
class AccountDeletion {
    @Id @Column(length = 64)
    String digest;
    String subject;
    @Column(length = 1024)
    String issuer;
    @Column(columnDefinition = "text")
    String files;
    @Column(name = "next_attempt")
    Instant nextAttempt;

    static String digest(String subject) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(subject.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
