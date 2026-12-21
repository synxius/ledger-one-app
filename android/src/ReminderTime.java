package app.ledgerone.mobile;

import java.time.LocalTime;
import java.time.ZonedDateTime;

final class ReminderTime {
    // ISO weekdays, Monday = 1. Work in calendar days so travel and DST do not shift the hour.
    static ZonedDateTime next(ZonedDateTime now, LocalTime time, String mode, int weekdayMask, int day) {
        if (!("daily".equals(mode) || "weekly".equals(mode) || "monthly".equals(mode))
                || ("monthly".equals(mode) && (day < 1 || day > 28)))
            throw new IllegalArgumentException("Invalid schedule");
        for (int offset = 0; offset <= 31; offset++) {
            var date = now.toLocalDate().plusDays(offset);
            if ("weekly".equals(mode) && (weekdayMask & (1 << date.getDayOfWeek().getValue())) == 0) continue;
            if ("monthly".equals(mode) && day != date.getDayOfMonth()) continue;
            var at = date.atTime(time).atZone(now.getZone());
            if (at.isAfter(now)) return at;
        }
        throw new IllegalArgumentException("No selected days");
    }
}
