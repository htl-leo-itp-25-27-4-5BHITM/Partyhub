package at.htl.user;

import at.htl.security.KeycloakAccountService;
import at.htl.media.ImageFiles;
import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.*;
import jakarta.transaction.Transactional;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.time.Instant;

@ApplicationScoped
public class AccountCleanup {
    @Inject EntityManager em;
    @Inject KeycloakAccountService keycloak;
    @ConfigProperty(name = "partyhub.keycloak.issuer") String issuer;
    @Inject ImageFiles imageFiles;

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
        if (job.subject != null) {
            try {
                if (!issuer.equals(job.issuer)) throw new IllegalStateException();
                keycloak.deleteIdentity(job.subject);
                job.subject = null;
                job.issuer = null;
            } catch (RuntimeException failure) {
                Logger.getLogger(AccountCleanup.class).warn("Account cleanup pending: Keycloak identity");
            }
        }
        // An unavailable identity provider or one bad file must not retain unrelated uploads.
        var remaining = new java.util.ArrayList<String>();
        if (job.files != null) {
            for (String file : job.files.lines().toList()) {
                try {
                    imageFiles.removeAccountFile(file);
                } catch (IOException | RuntimeException failure) {
                    remaining.add(file);
                }
            }
        }
        if (!remaining.isEmpty()) Logger.getLogger(AccountCleanup.class).warn("Account cleanup pending: uploads");
        job.files = remaining.isEmpty() ? null : String.join("\n", remaining);
        job.nextAttempt = job.subject == null && job.files == null ? null : Instant.now().plusSeconds(120);
    }
}
