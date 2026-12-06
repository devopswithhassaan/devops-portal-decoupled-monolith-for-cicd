// The public site (index.html). It talks to the backend through nginx:
//   GET  /api/content     learning content stored in MongoDB
//   GET  /api/health      backend + database status
//   GET  /api/auth/me     who is signed in
//   POST /api/auth/logout sign out
import { useEffect, useState } from "react";
import { fetchJson, readToken, writeToken } from "./api.js";
import AuthDialog from "./AuthDialog.jsx";
import Brand from "./Brand.jsx";

export default function Home() {
  const [content, setContent] = useState(null);   // { topics, learningPaths, resources }
  const [contentError, setContentError] = useState(false);
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState(null);   // null (closed), "login" or "signup"

  useEffect(() => {
    fetchJson("/api/content")
      .then((result) => (result.ok ? setContent(result.body) : setContentError(true)))
      .catch(() => setContentError(true));

    (async () => {
      let signedIn = null;
      if (readToken()) {
        try {
          const result = await fetchJson("/api/auth/me");
          if (result.ok) signedIn = result.body.user;
          else if (result.status === 401) writeToken(null);   // expired or signed out elsewhere
        } catch {}
      }
      setUser(signedIn);

      // Links like http://localhost:8080/#signin or #signup open the dialog directly
      // (portal.html sends you to #signin when you are not signed in).
      if (["#signin", "#signup"].includes(location.hash)) {
        if (signedIn) location.replace("portal.html");
        else setAuthMode(location.hash === "#signup" ? "signup" : "login");
      }
    })();
  }, []);

  async function signOut() {
    try {
      await fetchJson("/api/auth/logout", { method: "POST" });
    } catch {}
    writeToken(null);
    setUser(null);
  }

  return (
    <>
      <header className="site-header">
        <Brand href="#" />
        <nav aria-label="Main navigation">
          <a href="portal.html" className="nav-portal">My portal</a>
          <a href="#topics">Topics</a>
          <a href="#learning-paths">Labs</a>
          <a href="#resources">Resources</a>
          <a href="#status">Status</a>
        </nav>
        <div className="auth-area">
          {user ? (
            <>
              <span className="auth-user" title={user.email}>
                <span className="auth-avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
                <span className="auth-name">Hi, {user.name}</span>
              </span>
              <button className="auth-button auth-button-quiet" type="button" onClick={signOut}>Sign out</button>
            </>
          ) : (
            <button className="auth-button" type="button" onClick={() => setAuthMode("login")}>Sign in</button>
          )}
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-content">
            <p className="eyebrow">YOUR COHORT, YOUR PLAYGROUND</p>
            <h1>Build your DevOps<br /><span>foundations, hands-on.</span></h1>
            <p className="hero-copy">Follow practical learning paths in Linux, networking, Git, Docker, CI/CD, Kubernetes, Terraform, AWS, and observability. Learn the tools, practice the commands, and grow one step at a time.</p>
            <div className="hero-actions">
              <a className="button button-primary" href="#topics">Explore learning paths <span aria-hidden="true">→</span></a>
              {!user && <button className="button button-ghost" type="button" onClick={() => setAuthMode("signup")}>Create a free account</button>}
            </div>
          </div>
          <div className="hero-card" aria-label="The DevOps learning loop">
            <div className="terminal-top"><span></span><span></span><span></span><small>learning-loop.sh</small></div>
            <div className="terminal-code">
              <p><span className="terminal-prompt">$</span> learn</p>
              <p className="terminal-output">Understand the tools</p>
              <p><span className="terminal-prompt">$</span> practice</p>
              <p className="terminal-output">Make it work, break it, fix it</p>
              <p><span className="terminal-prompt">$</span> collaborate</p>
              <p className="terminal-output">Share what you learned <span className="cursor">▍</span></p>
            </div>
          </div>
        </section>

        <section className="stats" aria-label="Portal overview">
          <div><strong>09</strong><span>Learning paths</span></div>
          <div><strong>23</strong><span>Real-world scenarios</span></div>
          <div><strong>Sat–Sun</strong><span>Live classes, 2–5 PM</span></div>
        </section>

        <PortalTeaser user={user} onOpenAuth={setAuthMode} />
        <StatusPanel />

        <section className="section" id="topics">
          <div className="section-heading">
            <div>
              <p className="eyebrow">THE LEARNING PATH</p>
              <h2>Explore the learning paths</h2>
            </div>
            <p className="section-intro">Choose a topic to jump to beginner lessons, guided commands, and safe practice notes.</p>
          </div>
          {contentError ? (
            <p className="content-error">Could not load learning content from the backend. Is it running? Try: docker compose ps</p>
          ) : (
            <div className="topic-grid">
              {content?.topics.map((topic) => (
                // The Git practice page was replaced by the Git workbook in the student portal.
                <a className="topic-card" key={topic.title} href={topic.href === "#practice" ? "portal.html#downloads" : topic.href}>
                  <div className="topic-icon" aria-hidden="true">{topic.icon}</div>
                  <h3>{topic.title}</h3>
                  <p>{topic.description}</p>
                </a>
              ))}
            </div>
          )}
        </section>

        <section className="learning-paths-section" id="learning-paths">
          <div className="section">
            <div className="section-heading">
              <div>
                <p className="eyebrow">BUILD YOUR TOOLKIT</p>
                <h2>Hands-on learning paths</h2>
              </div>
              <p className="section-intro">Open a lesson to see its commands and what they do. Practice in a local or approved learning environment.</p>
            </div>
            <div className="lab-grid">
              {content?.learningPaths.map((path) => <LabCard key={path.id} path={path} />)}
            </div>
          </div>
        </section>

        <section className="section resources-section" id="resources">
          <div className="section-heading">
            <div>
              <p className="eyebrow">KEEP EXPLORING</p>
              <h2>Helpful resources</h2>
            </div>
            <p className="section-intro">Bookmark these trusted guides and come back whenever you need a refresher.</p>
          </div>
          <div className="resource-grid">
            {content?.resources.map((resource) => (
              <a className="resource-card" key={resource.url} href={resource.url} target="_blank" rel="noopener noreferrer">
                <span>{resource.category}</span>
                <strong>{resource.title}</strong>
                <p>{resource.description}</p>
              </a>
            ))}
          </div>
        </section>
      </main>

      <footer>
        <Brand href="#" className="brand footer-brand" />
        <p>Made for curious minds and collaborative cohorts.</p>
        <a href="#" className="back-to-top">Back to top ↑</a>
      </footer>

      <AuthDialog mode={authMode} onModeChange={setAuthMode} onClose={() => setAuthMode(null)} />
    </>
  );
}

function PortalTeaser({ user, onOpenAuth }) {
  return (
    <section className="section portal-section" id="portal">
      <div className="portal-locked">
        <div className="portal-locked-copy">
          <p className="eyebrow">STUDENT PORTAL</p>
          <h2>Everything for your cohort, in one place</h2>
          {user ? (
            <>
              <p className="section-intro">Your classes, announcements, workbooks and scenario progress are waiting in your portal.</p>
              <div className="portal-locked-actions">
                <a className="button button-primary" href="portal.html">Open my portal <span aria-hidden="true">→</span></a>
              </div>
            </>
          ) : (
            <>
              <p className="section-intro">Create a free account to unlock the members-only portal. Your progress is stored in MongoDB, so it follows you to any device.</p>
              <div className="portal-locked-actions">
                <button className="button button-primary" type="button" onClick={() => onOpenAuth("signup")}>Create a free account</button>
                <button className="button button-outline" type="button" onClick={() => onOpenAuth("login")}>I already have an account</button>
              </div>
            </>
          )}
        </div>
        <ul className="locked-features">
          <li><span className="feature-icon" aria-hidden="true">PDF</span><strong>Real-world scenario workbooks</strong><small>7 Git and 16 Linux scenarios to download</small></li>
          <li><span className="feature-icon" aria-hidden="true">LIVE</span><strong>Weekend live classes</strong><small>Every Saturday and Sunday, 2–5 PM; joining records attendance</small></li>
          <li><span className="feature-icon" aria-hidden="true">%</span><strong>Track your progress</strong><small>Scenarios done, classes attended, and what is next</small></li>
          <li><span className="feature-icon" aria-hidden="true">NEW</span><strong>Announcements</strong><small>Notes from your instructor before each class</small></li>
        </ul>
      </div>
    </section>
  );
}

// Three boxes, one per container. The page itself proves nginx (frontend) is up;
// /api/health tells us about the backend and MongoDB. Checked every 10 seconds.
function StatusPanel() {
  const [health, setHealth] = useState(null);
  const [checkedAt, setCheckedAt] = useState(null);

  useEffect(() => {
    async function check() {
      let result = { status: 0, body: {} };
      try {
        result = await fetchJson("/api/health");
      } catch {}
      setHealth(result);
      setCheckedAt(new Date());
    }
    check();
    const timer = setInterval(check, 10000);
    return () => clearInterval(timer);
  }, []);

  const backendUp = health && (health.status === 200 || health.status === 503);
  const databaseUp = health?.body.database === "up";
  const cards = [
    { label: "frontend", up: true, detail: "nginx: serves this page, forwards /api" },
    { label: "backend", up: backendUp, detail: backendUp ? `Node.js · ${health.body.version} · container ${health.body.container}` : "not reachable" },
    { label: "mongodb", up: databaseUp, detail: databaseUp ? "database connected" : "not reachable" }
  ];

  return (
    <section className="section status-section" id="status" aria-live="polite">
      <div className="section-heading">
        <div>
          <p className="eyebrow">LIVE CONTAINERS</p>
          <h2>Platform status</h2>
        </div>
        <p className="section-intro">
          Each box is a separate container. Stop one with <code>docker compose stop backend</code> or <code>docker compose stop mongo</code> and watch this panel change.{" "}
          {checkedAt && `Last checked ${checkedAt.toLocaleTimeString()}`}
        </p>
      </div>
      <ul className="status-grid">
        {!health ? <li className="status-card">Checking services…</li> : cards.map((card) => (
          <li key={card.label} className={`status-card ${card.up ? "is-up" : "is-down"}`}>
            <strong>{card.label}</strong>
            <span className="status-state">{card.up ? "up" : "down"}</span>
            <small>{card.detail}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LabCard({ path }) {
  return (
    <article className="lab-card" id={path.id}>
      <div className="lab-heading">
        <span className="topic-icon" aria-hidden="true">{path.icon}</span>
        <h3>{path.title}</h3>
      </div>
      <p className="lab-description">{path.description}</p>
      <aside className="lab-note">
        <strong>Practice note</strong>
        <p>{path.note}</p>
      </aside>
      {path.lessons.map((lesson) => (
        <details className="lab-module" key={lesson.title}>
          <summary>{lesson.title}</summary>
          {lesson.file && (
            <div className="file-example">
              <p>Create {lesson.file.name} with this content:</p>
              <pre><code>{lesson.file.contents}</code></pre>
            </div>
          )}
          <ol className="command-list">
            {lesson.commands.map((command, i) => (
              <li key={i}>
                <code>{command.text}</code>
                <span>{command.note}</span>
              </li>
            ))}
          </ol>
        </details>
      ))}
    </article>
  );
}
