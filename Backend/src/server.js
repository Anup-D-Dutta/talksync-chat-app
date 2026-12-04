import "dotenv/config";
import http from "http";

import app from "./app.js";
import connectDB from "./config/db.js";
import { createSocketServer } from "./config/socket.js";
import { registerChatEvents } from "./sockets/chat.socket.js";

connectDB();

const server = http.createServer(app);

const io = createSocketServer(server);

// Register all socket events
registerChatEvents(io);

const PORT = process.env.PORT || 5000;

server.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
});
