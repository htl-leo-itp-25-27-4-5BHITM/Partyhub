package at.htl.dashboard;

import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.time.temporal.TemporalAdjusters;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * The daily or weekly buckets of a {@link DashboardRange}, and the counting rules shared by the host
 * dashboard and the admin statistics.
 */
public final class RangeBuckets {

    private final DashboardRange.Bucket bucket;
    private final LocalDate first;
    private final int step;
    private final int size;

    private RangeBuckets(DashboardRange.Bucket bucket, LocalDate first, int step, int size) {
        this.bucket = bucket;
        this.first = first;
        this.step = step;
        this.size = size;
    }

    /** Buckets from the range's first day to today; weekly buckets start on Mondays. */
    public static RangeBuckets of(DashboardRange range, LocalDate firstDay, LocalDate today) {
        boolean weekly = range.bucket() == DashboardRange.Bucket.WEEK;
        LocalDate first = weekly ? firstDay.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : firstDay;
        LocalDate last = weekly ? today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) : today;
        int step = weekly ? 7 : 1;
        int size = (int) (ChronoUnit.DAYS.between(first, last) / step) + 1;
        return new RangeBuckets(range.bucket(), first, step, size);
    }

    public DashboardRange.Bucket bucket() {
        return bucket;
    }

    public int size() {
        return size;
    }

    /** First day of bucket {@code index}. */
    public LocalDate start(int index) {
        return first.plusDays((long) index * step);
    }

    /** Bucket of the given day, or -1 when it lies outside the range. */
    public int index(LocalDate day) {
        long index = ChronoUnit.DAYS.between(first, day) / step;
        return index < 0 || index >= size ? -1 : (int) index;
    }

    /**
     * Keeps each key's earliest row. Used so a guest counts at most once per party and range:
     * their first join in the range.
     */
    public static <T> List<T> firstPerKey(List<T> rows, Function<T, ?> key, Function<T, LocalDateTime> occurredAt) {
        Map<Object, T> first = new LinkedHashMap<>();
        rows.stream()
                .sorted(Comparator.comparing(occurredAt))
                .forEach(row -> first.putIfAbsent(key.apply(row), row));
        return List.copyOf(first.values());
    }
}
