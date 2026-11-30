package at.htl.calendar;

import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.jboss.logging.Logger;

@ApplicationScoped
class CalendarDeliveryScheduler {
    private static final Logger LOG = Logger.getLogger(CalendarDeliveryScheduler.class);
    @Inject GoogleCalendarConfig config;
    @Inject GoogleCalendarService calendar;

    @Scheduled(every = "5s", concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    void deliver() {
        if (!config.enabled()) return;
        for (long id : calendar.due()) {
            try {
                calendar.deliver(id);
            } catch (RuntimeException e) {
                LOG.warnf("Google Calendar delivery %d could not be processed", id);
            }
        }
    }
}
