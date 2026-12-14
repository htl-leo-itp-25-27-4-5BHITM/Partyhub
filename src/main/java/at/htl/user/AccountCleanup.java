package at.htl.user;

import at.htl.security.KeycloakAccountService;
import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.*;
import jakarta.transaction.Transactional;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;

@ApplicationScoped
public class AccountCleanup {
    @Inject EntityManager em;
    @Inject KeycloakAccountService keycloak;
    @ConfigProperty(name = "partyhub.keycloak.issuer") String issuer;
    @ConfigProperty(name = "partyhub.media.upload-dir", defaultValue = "uploads/media") String media;
    @ConfigProperty(name = "partyhub.profile-picture.upload-dir", defaultValue = "uploads/profiles") String profiles;

    @Scheduled(every = "15s", concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    @Transactional(Transactional.TxType.NOT_SUPPORTED)
    void run() {
        for (String id : due()) process(id);
    }

    @Transactional
    java.util.List<String> due() {
        return em.createQuery("select d.digest from AccountDeletion d where d.nextAttempt <= :now order by d.nextAttempt", String.class)
                .setParameter("now", Instant.now()).setMaxResults(10).getResultList();
    }

    @Transactional
    public void process(String id) {
        AccountDeletion job = em.find(AccountDeletion.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (job == null || job.nextAttempt == null || job.nextAttempt.isAfter(Instant.now())) return;
        try {
            if (job.subject != null) {
                if (!issuer.equals(job.issuer)) throw new IllegalStateException();
                keycloak.deleteIdentity(job.subject);
                job.subject = null;
                job.issuer = null;
            }
            for (String file : job.files.lines().toList()) {
                Path root = Path.of(file.startsWith("party") ? media : profiles).toAbsolutePath().normalize();
                Path path = root.resolve(file).normalize();
                if (!path.startsWith(root) || Files.isSymbolicLink(path.getParent())) throw new IOException();
                Files.deleteIfExists(path);
            }
            // Only the subject digest survives to prevent stale bearer tokens provisioning a new profile.
            job.files = null;
            job.nextAttempt = null;
        } catch (IOException | RuntimeException failure) {
            job.nextAttempt = Instant.now().plusSeconds(120);
            Logger.getLogger(AccountCleanup.class).warn("Account cleanup pending, retry scheduled");
        }
    }
}
