// The student portal: members-only routes. Every route needs a signed-in user.
//
//   GET  /api/portal                      dashboard: announcements, materials, scenario progress, classroom
//   GET  /api/portal/materials/:id        download a scenario PDF
//   PUT  /api/portal/scenarios            save completed scenarios: { "done": ["git-1", "linux-4"] }
//   POST /api/portal/attendance           record attendance when joining the live class: { "sessionId": "..." }
//   GET  /api/portal/students             instructors only: every student's progress and attendance
//
// Announcements, materials, scenario titles and the class schedule live in data/portal.json.
// The PDFs live in materials/ and are never served by nginx, only through here.
const fs = require("node:fs");
const path = require("node:path");
const { userFromRequest } = require("./auth");
const portal = require("../data/portal.json");

const MATERIALS_DIR = path.join(__dirname, "..", "materials");
const CLASSROOM_URL = /^https:\/\//.test(process.env.CLASSROOM_URL || "") ? process.env.CLASSROOM_URL : "";

// Instructors are ordinary accounts whose email is listed in INSTRUCTOR_EMAILS (comma-separated).
function isInstructor(email) {
  return (process.env.INSTRUCTOR_EMAILS || "").toLowerCase().split(",").map((e) => e.trim()).includes(email);
}

const SCENARIO_IDS = new Set(
  Object.entries(portal.scenarios).flatMap(([track, titles]) => titles.map((_, i) => `${track}-${i + 1}`))
);

function fileSizeKb(file) {
  try {
    return Math.round(fs.statSync(path.join(MATERIALS_DIR, file)).size / 1024);
  } catch {
    return null;   // file missing: the dashboard still loads, the download returns 404
  }
}

// Check-in is open from a few minutes before the class until it ends.
function checkInWindow(session) {
  const start = new Date(session.start).getTime();
  const opens = start - portal.classroom.checkInOpensMinutesBefore * 60 * 1000;
  const closes = start + session.minutes * 60 * 1000;
  return { opens, closes };
}

function addPortalRoutes(app, db) {
  // Members only: everything below needs a valid sign-in token.
  app.use("/api/portal", async (req, res, next) => {
    const user = await userFromRequest(db, req);
    if (!user) return res.status(401).json({ error: "Sign in to open the student portal." });
    req.user = user;
    next();
  });

  app.get("/api/portal", async (req, res) => {
    const email = req.user._id;
    const saved = await db.collection("scenario_progress").findOne({ _id: email });
    const attended = new Set(
      (await db.collection("attendance").find({ email }).toArray()).map((a) => a.sessionId)
    );

    res.json({
      user: { name: req.user.name, email, memberSince: req.user.createdAt, isInstructor: isInstructor(email) },
      cohort: portal.cohort,
      announcements: [...portal.announcements].sort((a, b) => b.date.localeCompare(a.date)),   // newest first
      materials: portal.materials.map(({ file, downloadName, ...m }) => ({ ...m, sizeKb: fileSizeKb(file) })),
      scenarios: portal.scenarios,
      done: saved ? saved.done : [],
      classroom: {
        meetingUrl: CLASSROOM_URL,
        timetable: portal.classroom.timetable,
        checkInOpensMinutesBefore: portal.classroom.checkInOpensMinutesBefore,
        attendedCount: attended.size,
        sessions: portal.classroom.sessions.map((s) => ({ ...s, attended: attended.has(s.id) }))
      }
    });
  });

  app.get("/api/portal/materials/:id", (req, res) => {
    const material = portal.materials.find((m) => m.id === req.params.id);
    if (!material) return res.status(404).json({ error: "No such download" });

    const file = path.join(MATERIALS_DIR, material.file);
    if (!fs.existsSync(file)) return res.status(404).json({ error: "This file is not on the server yet" });
    console.log(`${req.user.name} downloaded ${material.id}`);
    res.download(file, material.downloadName);
  });

  app.put("/api/portal/scenarios", async (req, res) => {
    const { done } = req.body || {};
    if (!Array.isArray(done) || done.length > SCENARIO_IDS.size || !done.every((id) => SCENARIO_IDS.has(id))) {
      return res.status(400).json({ error: "'done' must be a list of scenario ids such as \"git-1\"" });
    }
    const unique = [...new Set(done)];
    await db.collection("scenario_progress").updateOne(
      { _id: req.user._id },
      { $set: { done: unique, updatedAt: new Date() } },
      { upsert: true }
    );
    res.json({ done: unique });
  });

  app.post("/api/portal/attendance", async (req, res) => {
    const { sessionId } = req.body || {};
    const session = portal.classroom.sessions.find((s) => s.id === sessionId);
    if (!session) return res.status(404).json({ error: "No such class" });

    const { opens, closes } = checkInWindow(session);
    const now = Date.now();
    if (now < opens) return res.status(409).json({ error: "Check-in is not open yet." });
    if (now > closes) return res.status(409).json({ error: "This class has ended." });

    const email = req.user._id;
    await db.collection("attendance").updateOne(
      { _id: `${email}|${session.id}` },
      { $set: { email, sessionId: session.id, checkedInAt: new Date() } },
      { upsert: true }
    );
    console.log(`${req.user.name} checked in to ${session.id}`);
    res.json({ sessionId: session.id, attended: true });
  });

  app.get("/api/portal/students", async (req, res) => {
    if (!isInstructor(req.user._id)) return res.status(403).json({ error: "Instructors only." });

    const users = await db.collection("users").find({}).toArray();
    const progress = new Map((await db.collection("scenario_progress").find({}).toArray()).map((p) => [p._id, p]));
    const attendance = await db.collection("attendance").find({}).toArray();

    const students = users
      .filter((u) => !isInstructor(u._id))
      .map((u) => {
        const saved = progress.get(u._id);
        return {
          name: u.name,
          email: u._id,
          joined: u.createdAt,
          scenariosDone: saved ? saved.done.length : 0,
          lastActive: saved ? saved.updatedAt : null,
          classesAttended: attendance.filter((a) => a.email === u._id).length
        };
      })
      .sort((a, b) => b.scenariosDone - a.scenariosDone || a.name.localeCompare(b.name));

    res.json({ totalScenarios: SCENARIO_IDS.size, totalClasses: portal.classroom.sessions.length, students });
  });
}

module.exports = { addPortalRoutes, checkInWindow, isInstructor };
