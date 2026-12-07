const mongoose = require("mongoose");
const dns = require("dns");
const bcrypt = require("bcryptjs");

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (_) {}

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/sidheshwar_gold_finance";
const ADMIN_EMAIL = (process.env.DEFAULT_ADMIN_EMAIL || "admin@sidheshwar.com").toLowerCase().trim();
const ADMIN_PASSWORD = process.env.DEFAULT_ADMIN_PASSWORD || "Admin@Sidheshwar2026";
const ADMIN_NAME = process.env.DEFAULT_ADMIN_NAME || "Siddheshwar Owner";

async function runSeed() {
  console.log("Connecting to MongoDB...");
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;

  // 1. Seed Initial Admin User
  const usersColl = db.collection("users");
  const existingAdmin = await usersColl.findOne({ email: ADMIN_EMAIL });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
    await usersColl.insertOne({
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      passwordHash,
      role: "admin",
      phone: "+91 8329465301",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    console.log(`Seeded admin account: ${ADMIN_EMAIL}`);
  } else {
    console.log(`Admin account already exists: ${ADMIN_EMAIL}`);
  }

  // 2. Seed Default AppSettings
  const settingsColl = db.collection("appsettings");
  await settingsColl.updateOne(
    {},
    {
      $setOnInsert: {
        shopName: "SIDHESHWAR JEWELLERS",
        phone: "+91 8329465301",
        address: "Sarafa Bazaar, Main Road",
        defaultMonthlyInterestRate: 2.0,
        defaultInterestMode: "yearly_compound",
        timezone: "Asia/Kolkata",
        currency: "INR",
        hideNumbersMode: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    },
    { upsert: true }
  );

  console.log("Gold Finance database ready.");
  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
