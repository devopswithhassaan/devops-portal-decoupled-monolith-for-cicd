// Starts the API: connects to MongoDB, loads starter content, listens on port 3000.
const path = require("node:path");
const { MongoClient } = require("mongodb");
const { createApp } = require("./app");

// "mongo" is the service name in docker-compose.yml. Docker's DNS turns it into
// the database container's IP address.
const MONGO_URL = process.env.MONGO_URL || "mongodb://localhost:27017/devops_portal";
const PORT = Number(process.env.PORT) || 3000;

async function seedContent(db) {
  const content = db.collection("content");
  if ((await content.countDocuments()) > 0) return;

  const data = require(path.join(__dirname, "..", "data", "content.json"));
  const docs = Object.entries(data).map(([section, items]) => ({ _id: section, items }));
  await content.insertMany(docs);
  console.log(`Seeded ${docs.length} content sections into MongoDB`);
}

async function main() {
  const client = new MongoClient(MONGO_URL, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const db = client.db();
  console.log("Connected to MongoDB");
  await seedContent(db);

  // 0.0.0.0 so other containers (nginx) can reach the API.
  const server = createApp(db).listen(PORT, "0.0.0.0", () => {
    console.log(`Backend listening on port ${PORT}`);
  });

  // `docker stop` sends SIGTERM: finish requests, close the DB, then exit.
  process.on("SIGTERM", () => {
    console.log("SIGTERM received, shutting down");
    server.close(() => client.close().then(() => process.exit(0)));
  });
}

if (require.main === module) {
  main().catch((error) => {
    // Exit with an error so Docker's restart policy tries again.
    console.error("Startup failed:", error.message);
    process.exit(1);
  });
}

module.exports = { seedContent };
