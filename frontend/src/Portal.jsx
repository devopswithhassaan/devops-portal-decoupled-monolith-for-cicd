// The student portal (portal.html). Signed-in students only:
//   GET  /api/portal               announcements, classes, downloads, scenario progress
//   GET  /api/portal/materials/:id download a scenario PDF
//   PUT  /api/portal/scenarios     save completed scenarios
//   POST /api/portal/attendance    record attendance when the student joins a class
//   GET  /api/portal/students      instructors only: every student's progress
import { useEffect, useRef, useState } from "react";
import { dateFormat, fetchJson, readToken, sendJson, timeFormat, writeToken } from "./api.js";
import Brand from "./Brand.jsx";
import Classroom, { classState } from "./Classroom.jsx";

const trackNames = { git: "Git workflows", linux: "Linux operations" };

function goToSignIn() {
  location.replace("index.html#signin");
}

export default function Portal() {
  const [portal, setPortal] = useState(null);
  const [message, setMessage] = useState("Loading your portal…");
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!readToken()) return goToSignIn();
    fetchJson("/api/portal")
      .then((result) => {
        if (result.status === 401) {
          writeToken(null);   // expired or signed out elsewhere
          return goToSignIn();
        }
        if (!result.ok) return setMessage(`Could not load your portal (HTTP ${result.status}).`);
        setPortal(result.body);
      })
      .catch(() => setMessage("The backend is not reachable. Is it running? Try: docker compose ps"));

    const timer = setInterval(() => setNow(Date.now()), 30000);   // keep the countdown and the Join button fresh
    return () => clearInterval(timer);
  }, []);

  async function joinClass(sessionId) {
    try {
      const result = await sendJson("/api/portal/attendance", "POST", { sessionId });
      if (!result.ok) return;
      setPortal((p) => {
        const already = p.classroom.sessions.find((s) => s.id === sessionId).attended;
        return {
          ...p,
          classroom: {
            ...p.classroom,
            attendedCount: p.classroom.attendedCount + (already ? 0 : 1),
            sessions: p.classroom.sessions.map((s) => (s.id === sessionId ? { ...s, attended: true } : s))
          }
        };
      });
    } catch {}
  }

  async function toggleScenario(id, done) {
    const previous = portal.done;
    const updated = done ? [...new Set([...previous, id])] : previous.filter((x) => x !== id);
    setPortal((p) => ({ ...p, done: updated }));   // tick straight away, save in the background
    try {
      const result = await sendJson("/api/portal/scenarios", "PUT", { done: updated });
      if (!result.ok) throw new Error(`HTTP ${result.status}`);
    } catch {
      setPortal((p) => ({ ...p, done: previous }));   // put the tick back the way it was
      alert("Could not save: is the backend running?");
    }
  }

  return (
    <>
      <header className="site-header">
        <Brand />
        <nav aria-label="Portal navigation">
          <a href="#classroom">Classroom</a>
          <a href="#downloads">Downloads</a>
          <a href="#scenario-tracker">Scenarios</a>
          <a href="index.html">Course site</a>
        </nav>
        <div className="auth-area">{portal && <UserMenu user={portal.user} />}</div>
      </header>

      <main className="section portal-section" aria-live="polite">
        {!portal ? <p className="portal-loading">{message}</p> : (
          <div className="portal-dashboard">
            <WelcomeStrip portal={portal} now={now} />
            {portal.user.isInstructor && <InstructorView />}

            <div className="portal-grid">
              <Classroom classroom={portal.classroom} now={now} onJoin={joinClass} />
              <article className="portal-card" id="announcements">
                <p className="card-label">ANNOUNCEMENTS</p>
                <h3>From your instructor</h3>
                <ul className="announcement-list">
                  {portal.announcements.map((a) => (
                    <li className="announcement" key={a.date + a.title}>
                      <small>{dateFormat.format(new Date(a.date))}</small>
                      <strong>{a.title}</strong>
                      <p>{a.text}</p>
                    </li>
                  ))}
                </ul>
              </article>
            </div>

            <Downloads materials={portal.materials} />
            <Tracker scenarios={portal.scenarios} done={portal.done} onToggle={toggleScenario} />
            <Rules />
          </div>
        )}
      </main>

      <footer>
        <Brand className="brand footer-brand" />
        <p>Questions? Ask your instructor in the next live class.</p>
        <a href="#" className="back-to-top">Back to top ↑</a>
      </footer>

      {portal && <WelcomeDialog portal={portal} />}
    </>
  );
}

function UserMenu({ user }) {
  async function signOut() {
    try {
      await fetchJson("/api/auth/logout", { method: "POST" });
    } catch {}
    writeToken(null);
    location.href = "index.html";
  }
  return (
    <>
      <span className="auth-user" title={user.email}>
        <span className="auth-avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
        <span className="auth-name">{user.name}</span>
      </span>
      <button className="auth-button auth-button-quiet" type="button" onClick={signOut}>Sign out</button>
    </>
  );
}

function totalScenarios(scenarios) {
  return Object.values(scenarios).reduce((n, list) => n + list.length, 0);
}

// The first scenario not yet ticked, in workbook order.
function nextScenario({ scenarios, done }) {
  for (const [track, titles] of Object.entries(scenarios)) {
    const i = titles.findIndex((_, n) => !done.includes(`${track}-${n + 1}`));
    if (i !== -1) return `${trackNames[track] || track}, scenario ${i + 1}: ${titles[i]}`;
  }
  return null;
}

function WelcomeStrip({ portal, now }) {
  const hour = new Date(now).getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const total = totalScenarios(portal.scenarios);
  const percent = Math.round((portal.done.length / total) * 100);
  const upNext = nextScenario(portal);
  const nextClass = classState(portal.classroom, now).next;

  return (
    <div className="portal-welcome">
      <div>
        <p className="eyebrow">STUDENT PORTAL{portal.cohort && ` · ${portal.cohort.toUpperCase()}`}</p>
        <h1>{greeting}, {portal.user.name.split(" ")[0]}</h1>
        <p className="section-intro">{portal.user.email} · student since {dateFormat.format(new Date(portal.user.memberSince))}</p>
      </div>
      <ul className="portal-stats">
        <li><strong>{portal.done.length}/{total}</strong><span>Scenarios done</span></li>
        <li><strong>{portal.classroom.attendedCount}</strong><span>Classes attended</span></li>
        <li><strong>{nextClass ? dateFormat.format(new Date(nextClass.start)) : "–"}</strong><span>Next class</span></li>
      </ul>
      <div className="course-progress">
        <div className="course-progress-label"><span>Your course progress</span><strong>{percent}%</strong></div>
        <div className="course-bar"><span style={{ width: `${percent}%` }}></span></div>
        <a className="course-next" href="#scenario-tracker">
          {upNext ? `Next up → ${upNext}` : "All scenarios done. Time for your final submission!"}
        </a>
      </div>
    </div>
  );
}

function Downloads({ materials }) {
  return (
    <article className="portal-card downloads-card" id="downloads">
      <p className="card-label">DOWNLOADS</p>
      <h3>Real-world scenario workbooks</h3>
      <p className="card-intro">Work through each scenario in order. Replace placeholders such as <code>&lt;commit-hash&gt;</code> with your real values.</p>
      <ul className="material-list">
        {materials.map((m) => <Material key={m.id} material={m} />)}
      </ul>
    </article>
  );
}

// The PDFs need the sign-in token, so a plain link won't do: fetch the file,
// then hand it to the browser as a download.
function Material({ material: m }) {
  const [state, setState] = useState("Download");

  async function download() {
    setState("Downloading…");
    try {
      const response = await fetch(`/api/portal/materials/${m.id}`, { headers: { Authorization: `Bearer ${readToken()}` } });
      if (response.status === 401) return goToSignIn();
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `${m.title}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      setState("✓ Downloaded");
    } catch (error) {
      setState("Try again");
      alert(`Download failed (${error.message}).`);
    }
  }

  return (
    <li className="material-item">
      <span className={`material-badge track-${m.track}`}>{m.track.toUpperCase()}</span>
      <div className="material-copy">
        <strong>{m.title}</strong>
        <small>{m.summary}</small>
        <span className="material-meta">PDF · {m.pages} pages{m.sizeKb ? ` · ${m.sizeKb} KB` : ""}</span>
      </div>
      <button className="button button-primary material-download" type="button" disabled={state === "Downloading…"} onClick={download}>
        {state}
      </button>
    </li>
  );
}

function Tracker({ scenarios, done, onToggle }) {
  return (
    <article className="portal-card tracker-card" id="scenario-tracker">
      <div className="tracker-head">
        <div>
          <p className="card-label">SCENARIO TRACKER</p>
          <h3>Your real-world scenarios</h3>
        </div>
        <p className="card-intro">Tick a scenario when you have completed it and taken your screenshots. Saved to your account.</p>
      </div>
      <div className="tracker-columns">
        {Object.entries(scenarios).map(([track, titles]) => {
          const doneHere = titles.filter((_, i) => done.includes(`${track}-${i + 1}`)).length;
          return (
            <section className="tracker-column" key={track}>
              <div className="tracker-column-head">
                <strong>{trackNames[track] || track}</strong>
                <span>{doneHere}/{titles.length}</span>
              </div>
              <div className="tracker-bar"><span style={{ width: `${(doneHere / titles.length) * 100}%` }}></span></div>
              <ol className="tracker-list">
                {titles.map((title, i) => {
                  const id = `${track}-${i + 1}`;
                  const checked = done.includes(id);
                  return (
                    <li key={id} className={checked ? "is-done" : ""}>
                      <label>
                        <input type="checkbox" checked={checked} onChange={(e) => onToggle(id, e.target.checked)} />
                        <span className="tracker-number">{i + 1}</span>
                        <span>{title}</span>
                      </label>
                    </li>
                  );
                })}
              </ol>
            </section>
          );
        })}
      </div>
    </article>
  );
}

function Rules() {
  return (
    <div className="portal-grid">
      <article className="portal-card">
        <p className="card-label">FINAL SUBMISSION</p>
        <h3>What to hand in</h3>
        <ul className="check-list">
          <li>Your GitHub repository URL.</li>
          <li>Screenshots of every scenario you practised.</li>
          <li>For incidents: a short report with the evidence, cause, fix, verification and rollback plan.</li>
        </ul>
      </article>
      <article className="portal-card">
        <p className="card-label">PROFESSIONAL RULES</p>
        <h3>Habits that keep production safe</h3>
        <ul className="check-list">
          <li>Observe first: don't guess, reboot or restart as a first response.</li>
          <li>Never commit directly to <code>main</code>, and never force-push a shared branch.</li>
          <li>Never put passwords, tokens or secrets in Git, screenshots or shell history.</li>
          <li>Don't use <code>chmod 777</code> or delete logs blindly as a fix.</li>
          <li>A running process is not proof of health: verify the actual response.</li>
        </ul>
      </article>
    </div>
  );
}

// Instructors only (INSTRUCTOR_EMAILS): every student's progress.
function InstructorView() {
  const [data, setData] = useState(null);

  useEffect(() => {
    fetchJson("/api/portal/students").then((result) => result.ok && setData(result.body)).catch(() => {});
  }, []);

  if (!data) return null;
  const { students, totalScenarios: total, totalClasses } = data;
  return (
    <article className="portal-card instructor-card" id="instructor">
      <div className="tracker-head">
        <div>
          <p className="card-label">INSTRUCTOR VIEW</p>
          <h3>Your students' progress</h3>
        </div>
        <p className="card-intro">{students.length} student{students.length === 1 ? "" : "s"} · {total} scenarios · {totalClasses} classes this cohort.</p>
      </div>
      <div className="table-wrap">
        <table className="student-table">
          <thead><tr><th>Student</th><th>Scenarios</th><th>Classes</th><th>Joined</th><th>Last active</th></tr></thead>
          <tbody>
            {students.length === 0 && <tr><td colSpan={5}>No students yet. Share the sign-up link: /#signup</td></tr>}
            {students.map((s) => (
              <tr key={s.email}>
                <td><strong>{s.name}</strong><small>{s.email}</small></td>
                <td>
                  <span>{s.scenariosDone}/{total}</span>
                  <div className="mini-bar"><span style={{ width: `${(s.scenariosDone / total) * 100}%` }}></span></div>
                </td>
                <td>{s.classesAttended}/{totalClasses}</td>
                <td>{dateFormat.format(new Date(s.joined))}</td>
                <td>{s.lastActive ? dateFormat.format(new Date(s.lastActive)) : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

// Shown once, right after creating an account (portal.html?welcome).
function WelcomeDialog({ portal }) {
  const dialog = useRef(null);

  useEffect(() => {
    if (!new URLSearchParams(location.search).has("welcome")) return;
    history.replaceState(null, "", "portal.html");   // only once
    dialog.current.showModal();
  }, []);

  const next = classState(portal.classroom).next;
  const start = next && new Date(next.start);
  return (
    <dialog className="welcome-dialog" ref={dialog} aria-labelledby="welcome-title">
      <div className="welcome-hero">
        <span className="welcome-badge" aria-hidden="true">🎉</span>
        <p className="eyebrow">YOU'RE IN{portal.cohort && ` · ${portal.cohort.toUpperCase()}`}</p>
        <h2 id="welcome-title">Welcome to the cohort, {portal.user.name.split(" ")[0]}!</h2>
        <p>Your student account is ready. Here is how to get started:</p>
      </div>
      <ol className="welcome-steps">
        <li><strong>Download your workbooks</strong><span>Start with the Git workbook, scenarios 1–4.</span></li>
        <li>
          <strong>{start ? `Join your first class: ${dateFormat.format(start)}, ${timeFormat.format(start)}` : "Join your first live class"}</strong>
          <span>Classes run every Saturday and Sunday, 2–5 PM. The Join button opens 15 minutes early.</span>
        </li>
        <li><strong>Track your progress</strong><span>Tick each scenario when you finish it. Your instructor sees your progress too.</span></li>
      </ol>
      <form method="dialog"><button className="button button-primary welcome-go" type="submit">Let's go <span aria-hidden="true">→</span></button></form>
    </dialog>
  );
}
