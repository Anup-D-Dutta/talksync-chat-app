/**
 * Give (or remove) admin rights from the command line.
 *
 *   npm run make-admin -- someone@example.com
 *   npm run make-admin -- someone@example.com --remove
 *
 * This is the only way to create the FIRST admin. After that,
 * admins can promote other users from the Admin dashboard.
 */
import "dotenv/config";
import mongoose from "mongoose";
import { User } from "../src/modules/users/user.model.js";

const email = process.argv[2]?.trim().toLowerCase();
const remove = process.argv.includes("--remove");

if (!email || !email.includes("@")) {
    console.error("Usage: npm run make-admin -- user@example.com [--remove]");
    process.exit(1);
}

if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is missing in .env");
    process.exit(1);
}

try {

    await mongoose.connect(process.env.MONGO_URI);

    const user = await User.findOneAndUpdate(
        { email },
        { $set: remove ? { role: "USER" } : { role: "ADMIN", isBanned: false, bannedAt: null } },
        { new: true }
    );

    if (!user) {
        console.error(`❌ No user found with email ${email}. Register first, then run this again.`);
        process.exitCode = 1;
    } else {
        console.log(`✅ ${user.name} (@${user.username}) is now ${user.role === "ADMIN" ? "an ADMIN" : "a regular USER"}.`);
        console.log("   They should refresh the app (or log in again) to see the change.");
    }

} catch (err) {
    console.error("❌ Failed:", err.message);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}
