package app.ledgerone.mobile;

public final class LockSessionTest {
    private static void require(boolean condition, String reason) {
        if (!condition) throw new AssertionError(reason);
    }

    public static void main(String[] args) {
        require(LockSession.DEFAULT_MINUTES == 5, "Default delay");
        LockSession session = new LockSession();
        require(!session.resume(0, 5), "Cold start");
        for (int delay : new int[]{1,2,5,10,15}) {
            session.authenticated();
            session.background(1000);
            require(session.resume(999 + delay * 60000L, delay), "Just before timeout");
            session.background(2000000);
            session.background(2000500);
            require(!session.resume(2000000 + delay * 60000L, delay), "Deadline or repeated stop");
            require(!session.resume(2000001 + delay * 60000L, delay), "Expired session stays locked");
        }
        session.authenticated();
        session.background(50);
        session.invalidate();
        session.background(55);
        require(!session.resume(60, 5), "Screen off cancels pending grace");
        session.authenticated();
        session.invalidate();
        session.background(70);
        require(!session.resume(71, 5), "Screen off before the activity stops");
        for (int delay : new int[]{0, -1, 60, Integer.MAX_VALUE}) {
            session.authenticated();
            session.background(70);
            require(!session.resume(70, delay), "Immediate or unsupported delay");
        }
        session.authenticated();
        session.background(500);
        require(!session.resume(400, 5), "Elapsed time moved backwards");
        session.authenticated();
        require(session.resume(9000000, 5), "Time spent in the app does not trigger a lock");
        System.out.println("Lock session tests passed");
    }
}
