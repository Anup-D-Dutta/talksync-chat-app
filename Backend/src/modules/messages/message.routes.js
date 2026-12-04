import { Router } from "express";
import * as controller from "./message.controller.js";
import { uploadMedia } from "../../middlewares/upload.middleware.js";
import { protect } from "../../middlewares/auth.js";
// Import your multer middleware if you support attachments
// import { upload } from "../upload/upload.middleware.js";

const router = Router();

/**
 * Send Message
 */
router.post(
    "/",
    protect,
    // upload.array("attachments", 10),
    controller.sendMessage
);

/**
 * Photo / voice message (multipart)
 */
router.post(
    "/media",
    protect,
    uploadMedia.single("file"),
    controller.sendMediaMessage
);

/**
 * Emoji reactions
 */
router.put(
    "/:id/reactions",
    protect,
    controller.reactToMessage
);

/**
 * Call history (must be before "/:id" style routes)
 */
router.get(
    "/calls",
    protect,
    controller.getCallHistory
);

/**
 * Mark whole chat as read
 */
router.put(
    "/chat/:chatId/read",
    protect,
    controller.markChatAsRead
);

/**
 * Get Messages of a Chat
 */
router.get(
    "/chat/:chatId",
    protect,
    controller.getMessages
);

/**
 * Edit Message
 */
router.put(
    "/:id",
    protect,
    controller.editMessage
);

/**
 * Delete Message
 */
router.delete(
    "/:id",
    protect,
    controller.deleteMessage
);

/**
 * Clear Message
 */
router.delete(
    "/chat/:chatId/clear",
    protect,
    controller.clearChatMessages
);

/**
 * Mark as Read
 */
router.put(
    "/read/:id",
    protect,
    controller.markAsRead
);

// NOTE: call history is written by the server (sockets/chat.socket.js).
// The old POST /call route was removed so users can't fake call logs.

export default router;