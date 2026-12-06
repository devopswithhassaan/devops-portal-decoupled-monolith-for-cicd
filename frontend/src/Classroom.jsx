// Live classes. Like a real class platform: the Join button opens shortly before
// class, and joining (POST /api/portal/attendance) is what records attendance.
import { dateFormat, timeFormat } from "./api.js";

// Which class is open now (from a few minutes before it starts until it ends), and which is next.
export function classState(classroom, now = Date.now()) {
  const opensMs = classroom.checkInOpensMinutesBefore * 60 * 1000;
  const sessions = classroom.sessions.map((s) => {
    const start = new Date(s.start).getTime();
    return { ...s, startMs: start, opensMs: start - opensMs, endMs: start + s.minutes * 60 * 1000 };
  });
  const live = sessions.find((s) => now >= s.opensMs && now <= s.endMs) || null;
  const next = live || sessions.find((s) => s.startMs > now) || null;
  return { sessions, live, next };
}

function countdown(ms) {
  const minutes = Math.max(0, Math.round(ms / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `in ${days} day${days === 1 ? "" : "s"}, ${hours} h`;
  if (hours > 0) return `in ${hours} h ${minutes % 60} min`;
  return `in ${minutes} min`;
}

export default function Classroom({ classroom, now, onJoin }) {
  const { sessions, live, next } = classState(classroom, now);

  return (
    <article className="portal-card classroom-card" id="classroom">
      <p className="card-label"><span className="live-dot" aria-hidden="true"></span> CLASSROOM</p>
      {classroom.timetable && <p className="timetable">{classroom.timetable}</p>}

      {next ? <NextClass classroom={classroom} next={next} live={live} now={now} onJoin={onJoin} /> : (
        <>
          <h3>No classes scheduled</h3>
          <p className="card-intro">Your instructor will add the next sessions soon.</p>
        </>
      )}

      <h4 className="portal-subheading">Class schedule</h4>
      <ul className="class-schedule">
        {sessions.map((s) => {
          const start = new Date(s.start);
          const past = s.endMs < now;
          const isNext = next && s.id === next.id;
          const badge = s.attended ? "Attended" : past ? "Missed" : isNext ? (live ? "Live" : "Next") : "Upcoming";
          return (
            <li key={s.id} className={`class-item ${past ? "is-past" : ""} ${isNext ? "is-next" : ""}`}>
              <span className="class-date">
                <strong>{start.getDate()}</strong>
                <small>{start.toLocaleString(undefined, { month: "short" })}</small>
              </span>
              <span className="class-copy">
                <strong>{s.title}</strong>
                <small>{dateFormat.format(start)} · {timeFormat.format(start)}</small>
              </span>
              <span className={`class-badge ${s.attended ? "is-done" : ""}`}>{badge}</span>
            </li>
          );
        })}
      </ul>
    </article>
  );
}

function NextClass({ classroom, next, live, now, onJoin }) {
  const start = new Date(next.start);
  const url = classroom.meetingUrl;
  const status = live ? (now < next.startMs ? "Class opens soon: you can join now" : "Live now") : `Next class ${countdown(next.startMs - now)}`;
  const hint =
    next.attended ? "You joined this class: your attendance is recorded." :
    live && !url ? "Your instructor hasn't added the meeting link yet. Check the announcements." :
    live ? "Class is open. Joining records your attendance." :
    `The Join button opens ${classroom.checkInOpensMinutesBefore} minutes before class. Joining records your attendance.`;

  return (
    <>
      <p className={`class-status ${live ? "is-live" : ""}`}>{status}</p>
      <h3>{next.title}</h3>
      <p className="class-when">
        {dateFormat.format(start)} · {timeFormat.format(start)} – {timeFormat.format(new Date(next.endMs))} (your time) · {next.minutes} min
      </p>
      <div className="class-actions">
        {live && url ? (
          <a className="button button-primary" href={url} target="_blank" rel="noopener" onClick={() => onJoin(next.id)}>
            {next.attended ? "Rejoin class" : "Join class"}
          </a>
        ) : (
          <button className="button button-primary" type="button" disabled>Join class</button>
        )}
      </div>
      <p className="card-intro">{hint}</p>
    </>
  );
}
