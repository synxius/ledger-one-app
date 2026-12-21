package app.ledgerone.mobile;

import java.time.*;

public class ReminderTimeTest {
    static void verify(String now, String time, String mode, int mask, int day, String expected) {
        var actual = ReminderTime.next(ZonedDateTime.parse(now), LocalTime.parse(time), mode, mask, day);
        if (!actual.equals(ZonedDateTime.parse(expected))) throw new AssertionError(actual.toString());
    }
    public static void main(String[] args) {
        verify("2026-12-20T19:59+05:30","20:00","daily",0,1,"2026-12-20T20:00+05:30");
        verify("2026-12-20T20:00+05:30","20:00","daily",0,1,"2026-12-21T20:00+05:30");
        verify("2026-12-20T20:01Z","20:00","weekly",1<<7,1,"2026-12-27T20:00Z");
        verify("2026-12-19T20:01Z","20:00","weekly",1<<1|1<<3,1,"2026-12-21T20:00Z");
        verify("2026-12-31T20:01Z","20:00","monthly",0,1,"2027-01-01T20:00Z");
        verify("2027-01-28T20:01Z","20:00","monthly",0,28,"2027-02-28T20:00Z");
        verify("2026-03-07T20:01-05:00[America/New_York]","20:00","daily",0,1,"2026-03-08T20:00-04:00[America/New_York]");
        try {
            ReminderTime.next(ZonedDateTime.now(),LocalTime.NOON,"weekly",0,1);
            throw new AssertionError("Empty schedule accepted");
        } catch (IllegalArgumentException expected) {}
        System.out.println("Daily, weekday, monthly, DST and invalid reminder rules verified.");
    }
}
