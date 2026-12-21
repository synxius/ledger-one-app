package app.ledgerone.mobile;

/** In-memory only. All events come from the main thread, using elapsed realtime. */
final class LockSession {
    static final int DEFAULT_MINUTES = 5;
    private boolean authenticated;
    private long leftAt = -1;

    static int minutes(int value) {
        switch (value) {
            case 0: case 1: case 2: case 5: case 10: case 15: return value;
            default: return 0;
        }
    }

    void authenticated() {
        authenticated = true;
        leftAt = -1;
    }

    void background(long now) {
        // Repeated lifecycle callbacks must never renew the grace period.
        if (authenticated && leftAt < 0) leftAt = now;
    }

    boolean resume(long now, int delayMinutes) {
        if (!authenticated) return false;
        if (leftAt >= 0 && (now < leftAt || now - leftAt >= minutes(delayMinutes) * 60000L)) {
            invalidate();
            return false;
        }
        leftAt = -1;
        return true;
    }

    void invalidate() {
        authenticated = false;
        leftAt = -1;
    }
}
