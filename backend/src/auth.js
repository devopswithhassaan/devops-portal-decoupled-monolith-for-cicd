// Accounts: sign up, sign in, "who am I", sign out.
//
//   POST /api/auth/signup   { name, email, password }  -> { token, user }
//   POST /api/auth/login    { email, password }        -> { token, user }
//   GET  /api/auth/me       Authorization: Bearer <token> -> { user }
//   POST /api/auth/logout   Authorization: Bearer <token>
//
// Users live in the "users" collection (the email is the _id, so it is unique).
// Passwords are never stored: only a salted scrypt hash. Each sign-in creates a
// random token in the "sessions" collection that expires after 7 days.
const crypto = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN = /^[a-f0-9]{64}$/;
const SESSION_DAYS = 7;

async function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = (await scrypt(password, salt, 64)).toString("hex");
  return { salt, hash };
}

async function passwordMatches(password, user) {
  const { hash } = await hashPassword(password, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, "hex"), Buffer.from(user.hash, "hex"));
}

// What the browser is allowed to see: never the hash or salt.
function publicUser(user) {
  return { name: user.name, email: user._id, learnerId: user.learnerId };
}

function tokenFrom(req) {
  const token = (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  return TOKEN.test(token) ? token : null;
}

// The signed-in user for this request, or null. Used by every members-only route.
async function userFromRequest(db, req) {
  const token = tokenFrom(req);
  if (!token) return null;
  const session = await db.collection("sessions").findOne({ _id: token });
  if (!session) return null;
  if (Date.now() - new Date(session.createdAt).getTime() > SESSION_DAYS * 24 * 60 * 60 * 1000) {
    await db.collection("sessions").deleteOne({ _id: token });
    return null;
  }
  return db.collection("users").findOne({ _id: session.email });
}

function addAuthRoutes(app, db) {
  const users = () => db.collection("users");
  const sessions = () => db.collection("sessions");
  const currentUser = (req) => userFromRequest(db, req);

  async function startSession(user) {
    const token = crypto.randomBytes(32).toString("hex");
    await sessions().insertOne({ _id: token, email: user._id, createdAt: new Date() });
    return { token, user: publicUser(user) };
  }

  app.post("/api/auth/signup", async (req, res) => {
    const { name, email, password } = req.body || {};
    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

    if (cleanName.length < 1 || cleanName.length > 60) {
      return res.status(400).json({ error: "Enter your name (up to 60 characters)." });
    }
    if (!EMAIL.test(cleanEmail) || cleanEmail.length > 254) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (typeof password !== "string" || password.length < 8 || password.length > 200) {
      return res.status(400).json({ error: "Password must be at least 8 characters." });
    }
    if (await users().findOne({ _id: cleanEmail })) {
      return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
    }

    const user = {
      _id: cleanEmail,
      name: cleanName,
      ...(await hashPassword(password)),
      learnerId: `user-${crypto.randomBytes(12).toString("hex")}`,
      createdAt: new Date()
    };
    try {
      await users().insertOne(user);
    } catch (error) {
      // Two sign-ups with the same email at the same moment: MongoDB keeps one.
      if (error.code === 11000) {
        return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
      }
      throw error;
    }
    console.log(`Account created for ${cleanName}`);
    res.status(201).json(await startSession(user));
  });

  app.post("/api/auth/login", async (req, res) => {
    const { email, password } = req.body || {};
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!cleanEmail || typeof password !== "string" || password.length > 200) {
      return res.status(400).json({ error: "Enter your email and password." });
    }

    const user = await users().findOne({ _id: cleanEmail });
    if (!user || !(await passwordMatches(password, user))) {
      return res.status(401).json({ error: "Wrong email or password." });
    }
    console.log(`${user.name} signed in`);
    res.json(await startSession(user));
  });

  app.get("/api/auth/me", async (req, res) => {
    const user = await currentUser(req);
    if (!user) return res.status(401).json({ error: "Not signed in" });
    res.json({ user: publicUser(user) });
  });

  app.post("/api/auth/logout", async (req, res) => {
    const token = tokenFrom(req);
    if (token) await sessions().deleteOne({ _id: token });
    res.json({ ok: true });
  });
}

module.exports = { addAuthRoutes, userFromRequest };
