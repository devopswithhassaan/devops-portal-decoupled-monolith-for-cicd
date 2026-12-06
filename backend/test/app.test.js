// Unit tests: they use a tiny in-memory fake instead of a real MongoDB,
// so they run in seconds anywhere (your laptop, WSL, GitHub Actions).
const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../src/app");
const { seedContent } = require("../src/server");
const { checkInWindow } = require("../src/portal");

function fakeDb({ online = true } = {}) {
  const collections = {
    content: new Map([["topics", { _id: "topics", items: [{ title: "Docker" }] }]]),
    progress: new Map(),
    users: new Map(),
    sessions: new Map(),
    scenario_progress: new Map(),
    attendance: new Map()
  };
  return {
    async command() {
      if (!online) throw new Error("connection refused");
      return { ok: 1 };
    },
    collection(name) {
      const docs = collections[name];
      return {
        find: (filter = {}) => ({
          toArray: async () => [...docs.values()].filter((d) => Object.entries(filter).every(([k, v]) => d[k] === v))
        }),
        findOne: async ({ _id }) => docs.get(_id) || null,
        updateOne: async ({ _id }, { $set }) => docs.set(_id, { _id, ...$set }),
        insertOne: async (doc) => {
          if (docs.has(doc._id)) throw Object.assign(new Error("duplicate key"), { code: 11000 });
          docs.set(doc._id, doc);
        },
        deleteOne: async ({ _id }) => docs.delete(_id)
      };
    }
  };
}

async function request(db, method, url, body, token) {
  const server = createApp(db).listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined
    });
    const type = response.headers.get("content-type") || "";
    const data = type.includes("json") ? await response.json() : Buffer.from(await response.arrayBuffer());
    return { status: response.status, body: data, headers: response.headers };
  } finally {
    server.close();
  }
}

test("health is ok when the database answers", async () => {
  const { status, body } = await request(fakeDb(), "GET", "/api/health");
  assert.equal(status, 200);
  assert.equal(body.database, "up");
});

test("health is 503 when the database is down", async () => {
  const { status, body } = await request(fakeDb({ online: false }), "GET", "/api/health");
  assert.equal(status, 503);
  assert.equal(body.database, "down");
});

test("content is returned by section", async () => {
  const { body } = await request(fakeDb(), "GET", "/api/content");
  assert.deepEqual(body.topics, [{ title: "Docker" }]);
});

test("progress can be saved and read back", async () => {
  const db = fakeDb();
  const saved = await request(db, "PUT", "/api/progress/student-01", { completed: [3, 0, 3] });
  assert.deepEqual(saved.body.completed, [0, 3]);

  const read = await request(db, "GET", "/api/progress/student-01");
  assert.deepEqual(read.body.completed, [0, 3]);
});

test("new learners start with no progress", async () => {
  const { body } = await request(fakeDb(), "GET", "/api/progress/new-student");
  assert.deepEqual(body.completed, []);
});

test("bad input is rejected", async () => {
  assert.equal((await request(fakeDb(), "PUT", "/api/progress/student-01", { completed: "all" })).status, 400);
  assert.equal((await request(fakeDb(), "GET", "/api/progress/x")).status, 400);
});

test("the seed data has everything the frontend needs", () => {
  const data = require("../data/content.json");
  for (const section of ["topics", "learningPaths", "tasks", "resources"]) {
    assert.ok(data[section].length > 0, `${section} is empty`);
  }
});

test("seeding fills an empty database once", async () => {
  const inserted = [];
  let count = 0;
  const db = {
    collection: () => ({
      countDocuments: async () => count,
      insertMany: async (docs) => { inserted.push(...docs); count = docs.length; }
    })
  };
  await seedContent(db);
  await seedContent(db);   // second start: must not insert again
  assert.deepEqual(inserted.map((d) => d._id), ["topics", "learningPaths", "tasks", "resources"]);
});

const student = { name: "Ayesha", email: "Ayesha@Example.com", password: "s3cret-pass" };

test("a student can sign up, see who they are, and sign out", async () => {
  const db = fakeDb();
  const signup = await request(db, "POST", "/api/auth/signup", student);
  assert.equal(signup.status, 201);
  assert.equal(signup.body.user.name, "Ayesha");
  assert.equal(signup.body.user.email, "ayesha@example.com");
  assert.equal(signup.body.user.hash, undefined, "the password hash must never be sent");

  const me = await request(db, "GET", "/api/auth/me", undefined, signup.body.token);
  assert.equal(me.status, 200);
  assert.equal(me.body.user.email, "ayesha@example.com");

  await request(db, "POST", "/api/auth/logout", undefined, signup.body.token);
  assert.equal((await request(db, "GET", "/api/auth/me", undefined, signup.body.token)).status, 401);
});

test("the password is stored only as a hash", async () => {
  const db = fakeDb();
  await request(db, "POST", "/api/auth/signup", student);
  const stored = await db.collection("users").findOne({ _id: "ayesha@example.com" });
  assert.ok(!JSON.stringify(stored).includes(student.password));
});

test("sign in works with the right password only", async () => {
  const db = fakeDb();
  await request(db, "POST", "/api/auth/signup", student);

  const good = await request(db, "POST", "/api/auth/login", { email: "ayesha@example.com", password: student.password });
  assert.equal(good.status, 200);
  assert.match(good.body.token, /^[a-f0-9]{64}$/);

  const bad = await request(db, "POST", "/api/auth/login", { email: "ayesha@example.com", password: "wrong-password" });
  assert.equal(bad.status, 401);
  const unknown = await request(db, "POST", "/api/auth/login", { email: "nobody@example.com", password: "whatever1" });
  assert.equal(unknown.status, 401);
});

test("sign up rejects duplicates and bad input", async () => {
  const db = fakeDb();
  await request(db, "POST", "/api/auth/signup", student);
  assert.equal((await request(db, "POST", "/api/auth/signup", student)).status, 409);
  assert.equal((await request(db, "POST", "/api/auth/signup", { ...student, email: "not-an-email" })).status, 400);
  assert.equal((await request(db, "POST", "/api/auth/signup", { ...student, email: "b@example.com", password: "short" })).status, 400);
  assert.equal((await request(db, "POST", "/api/auth/signup", { ...student, email: "c@example.com", name: " " })).status, 400);
});

test("who-am-i needs a valid token", async () => {
  assert.equal((await request(fakeDb(), "GET", "/api/auth/me")).status, 401);
  assert.equal((await request(fakeDb(), "GET", "/api/auth/me", undefined, "f".repeat(64))).status, 401);
});

async function signedIn(db) {
  const { body } = await request(db, "POST", "/api/auth/signup", student);
  return body.token;
}

test("the student portal is for signed-in students only", async () => {
  const db = fakeDb();
  assert.equal((await request(db, "GET", "/api/portal")).status, 401);
  assert.equal((await request(db, "GET", "/api/portal/materials/git-scenarios")).status, 401);
  assert.equal((await request(db, "PUT", "/api/portal/scenarios", { done: [] })).status, 401);
});

test("the portal dashboard lists materials, scenarios and classes", async () => {
  const db = fakeDb();
  const { status, body } = await request(db, "GET", "/api/portal", undefined, await signedIn(db));
  assert.equal(status, 200);
  assert.equal(body.user.name, "Ayesha");
  assert.deepEqual(body.materials.map((m) => m.id), ["git-scenarios", "linux-scenarios"]);
  assert.equal(body.materials[0].file, undefined, "server file names stay private");
  assert.equal(body.scenarios.git.length, 7);
  assert.equal(body.scenarios.linux.length, 16);
  assert.ok(body.classroom.sessions.length > 0);
  assert.ok(body.announcements.length > 0);
  const dates = body.announcements.map((a) => a.date);
  assert.deepEqual(dates, [...dates].sort().reverse(), "newest announcement first");
});

test("a signed-in student can download the scenario PDFs", async () => {
  const db = fakeDb();
  const token = await signedIn(db);
  for (const id of ["git-scenarios", "linux-scenarios"]) {
    const { status, body, headers } = await request(db, "GET", `/api/portal/materials/${id}`, undefined, token);
    assert.equal(status, 200);
    assert.match(headers.get("content-disposition"), /attachment/);
    assert.equal(body.subarray(0, 5).toString(), "%PDF-");
  }
  assert.equal((await request(db, "GET", "/api/portal/materials/nope", undefined, token)).status, 404);
});

test("scenario progress is saved per student", async () => {
  const db = fakeDb();
  const token = await signedIn(db);
  const saved = await request(db, "PUT", "/api/portal/scenarios", { done: ["git-1", "linux-16", "git-1"] }, token);
  assert.deepEqual(saved.body.done, ["git-1", "linux-16"]);
  const { body } = await request(db, "GET", "/api/portal", undefined, token);
  assert.deepEqual(body.done, ["git-1", "linux-16"]);
  assert.equal((await request(db, "PUT", "/api/portal/scenarios", { done: ["git-99"] }, token)).status, 400);
});

test("class check-in only works while the class is open", async () => {
  const db = fakeDb();
  const token = await signedIn(db);
  assert.equal((await request(db, "POST", "/api/portal/attendance", { sessionId: "nope" }, token)).status, 404);

  const session = { start: "2030-01-01T10:00:00Z", minutes: 60 };
  const { opens, closes } = checkInWindow(session);
  assert.equal(new Date(opens).toISOString(), "2030-01-01T09:45:00.000Z");
  assert.equal(new Date(closes).toISOString(), "2030-01-01T11:00:00.000Z");
});

test("only instructors can see every student's progress", async () => {
  const db = fakeDb();
  const studentToken = await signedIn(db);
  await request(db, "PUT", "/api/portal/scenarios", { done: ["git-1", "git-2"] }, studentToken);
  assert.equal((await request(db, "GET", "/api/portal/students", undefined, studentToken)).status, 403);

  process.env.INSTRUCTOR_EMAILS = "teacher@example.com";
  try {
    const { body: teacher } = await request(db, "POST", "/api/auth/signup", { name: "Teacher", email: "Teacher@example.com", password: "teach-1234" });
    const { status, body } = await request(db, "GET", "/api/portal/students", undefined, teacher.token);
    assert.equal(status, 200);
    assert.equal(body.totalScenarios, 23);
    assert.deepEqual(body.students.map((s) => [s.name, s.scenariosDone]), [["Ayesha", 2]], "instructors are not listed");
    const me = await request(db, "GET", "/api/portal", undefined, teacher.token);
    assert.equal(me.body.user.isInstructor, true);
  } finally {
    delete process.env.INSTRUCTOR_EMAILS;
  }
});
