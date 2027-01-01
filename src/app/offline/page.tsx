export default function OfflinePage() {
  return (
    <main className="welcome-shell">
      <section className="welcome-card" aria-label="Offline">
        <div className="welcome-slide" style={{ minHeight: 260 }}>
          <span className="welcome-icon">
            <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 8.5S5 4 9 4h6c4 0 7 4.5 7 10" />
              <path d="M4 12a8 8 0 0 0 13.7 5.4" />
              <path d="M2 22 22 2" />
            </svg>
          </span>
          <p className="welcome-kicker">Offline</p>
          <h1>You’re away from the network.</h1>
          <p>
            GoWord can still open what you have already read and saved. Connect to sync your changes.
          </p>
        </div>
      </section>
    </main>
  );
}