// The REST API. It receives the database as a parameter, so tests can pass
// in a fake one and run without MongoDB.
const os = require("node:os");
const express = require("express");
const { addAuthRoutes } = require("./auth");
const { addPortalRoutes } = require("./portal");

const VERSION = process.env.APP_VERSION || "dev";
const LEARNER_ID = /^[a-zA-Z0-9_-]{4,64}$/;

function createApp(db) {
  const app = express();
  app.use(express.json({ limit: "10kb" }));

  // One log line per request: read them with `docker compose logs backend`.
  app.use((req, res, next) => {
    const started = Date.now();
    res.on("finish", () => {
      console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - started}ms`);
    });
    next();
  });

  // Health check: used by Docker, by the CI pipeline, and by the status panel.
  app.get("/api/health", async (req, res) => {
    let database = "up";
    try {
      await db.command({ ping: 1 });
    } catch {
      database = "down";
    }
    res.status(database === "up" ? 200 : 503).json({
      status: database === "up" ? "ok" : "degraded",
      database,
      version: VERSION,
      container: os.hostname()
    });
  });

  // All learning content (topics, learning paths, tasks, resources).
  app.get("/api/content", async (req, res) => {
    const sections = await db.collection("content").find().toArray();
    const content = Object.fromEntries(sections.map((section) => [section._id, section.items]));
    res.json(content);
  });

  // A learner's completed tasks.
  app.get("/api/progress/:learner", async (req, res) => {
    const { learner } = req.params;
    if (!LEARNER_ID.test(learner)) return res.status(400).json({ error: "Invalid learner id" });

    const saved = await db.collection("progress").findOne({ _id: learner });
    res.json({ learner, completed: saved ? saved.completed : [] });
  });

  app.put("/api/progress/:learner", async (req, res) => {
    const { learner } = req.params;
    if (!LEARNER_ID.test(learner)) return res.status(400).json({ error: "Invalid learner id" });

    const { completed } = req.body || {};
    const valid = Array.isArray(completed) && completed.length <= 100 &&
      completed.every((n) => Number.isInteger(n) && n >= 0 && n < 100);
    if (!valid) return res.status(400).json({ error: "'completed' must be a list of task numbers" });

    const unique = [...new Set(completed)].sort((a, b) => a - b);
    await db.collection("progress").updateOne(
      { _id: learner },
      { $set: { completed: unique, updatedAt: new Date() } },
      { upsert: true }
    );
    res.json({ learner, completed: unique });
  });

  // Sign up / sign in / sign out (see auth.js).
  addAuthRoutes(app, db);

  // Members-only student portal (see portal.js).
  addPortalRoutes(app, db);

  app.use((req, res) => res.status(404).json({ error: "Not found" }));

  // Any unexpected error (for example, MongoDB is down) becomes a clean 503.
  app.use((err, req, res, next) => {
    console.error(err.message);
    res.status(503).json({ error: "Service unavailable" });
  });

  return app;
}

module.exports = { createApp };
