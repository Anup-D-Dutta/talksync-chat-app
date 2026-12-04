import { Router } from "express";

import { protect } from "../../middlewares/auth.js";

import * as controller from "./chat.controller.js";

const router = Router();

/**
 * Private Chat
 */
router.post(
    "/private",
    protect,
    controller.createPrivateChat
);

/**
 * Group Chat
 */
router.post(
    "/group",
    protect,
    controller.createGroupChat
);

/**
 * Get All Chats
 */
router.get(
    "/",
    protect,
    controller.getMyChats
);

/**
 * Get Chat Details
 */
router.get(
    "/:id",
    protect,
    controller.getChatDetails
);

/**
 * Rename Group
 */
router.put(
    "/group/:id",
    protect,
    controller.renameGroup
);

/**
 * Add Members
 */
router.put(
    "/group/:id/members",
    protect,
    controller.addMembers
);

/**
 * Remove Member
 */
router.delete(
    "/group/:id/member/:userId",
    protect,
    controller.removeMember
);

/**
 * Leave Group
 */
router.delete(
    "/leave/:id",
    protect,
    controller.leaveGroup
);

/**
 * Delete Chat (private: any member, group: admin only)
 */
router.delete(
    "/:id",
    protect,
    controller.deleteChat
);

export default router;
