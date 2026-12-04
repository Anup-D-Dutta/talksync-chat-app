import asyncHandler from "../../utils/asyncHandler.js";
import ApiResponse from "../../utils/ApiResponse.js";
import * as service from "./chat.service.js";

/**
 * Create private chat
 * POST /api/chats/private
 */
export const createPrivateChat = asyncHandler(async (req, res) => {

    const chat = await service.createPrivateChat(
        req.user._id,
        req.body.receiverId
    );

    res.status(201).json(
        new ApiResponse(
            201,
            "Private chat created successfully.",
            chat
        )
    );

});

/**
 * Create group chat
 * POST /api/chats/group
 */
export const createGroupChat = asyncHandler(async (req, res) => {

    const { name, members } = req.body;

    const chat = await service.createGroupChat(
        req.user._id,
        name,
        members
    );

    res.status(201).json(
        new ApiResponse(
            201,
            "Group created successfully.",
            chat
        )
    );

});

/**
 * Get all chats
 * GET /api/chats
 */
export const getMyChats = asyncHandler(async (req, res) => {

    const chats = await service.getMyChats(req.user._id);

    res.json(
        new ApiResponse(
            200,
            "Chats fetched successfully.",
            chats
        )
    );

});

/**
 * Get chat details
 * GET /api/chats/:id
 */
export const getChatDetails = asyncHandler(async (req, res) => {

    const chat = await service.getChatDetails(
        req.user._id,
        req.params.id
    );

    res.json(
        new ApiResponse(
            200,
            "Chat fetched successfully.",
            chat
        )
    );

});

/**
 * Rename group
 * PUT /api/chats/group/:id
 */
export const renameGroup = asyncHandler(async (req, res) => {

    const chat = await service.renameGroup(
        req.user._id,
        req.params.id,
        req.body.name
    );

    res.json(
        new ApiResponse(
            200,
            "Group renamed successfully.",
            chat
        )
    );

});

/**
 * Add members
 * PUT /api/chats/group/:id/members
 */
export const addMembers = asyncHandler(async (req, res) => {

    const chat = await service.addMembers(
        req.user._id,
        req.params.id,
        req.body.members
    );

    res.json(
        new ApiResponse(
            200,
            "Members added successfully.",
            chat
        )
    );

});

/**
 * Remove member
 * DELETE /api/chats/group/:id/member/:userId
 */
export const removeMember = asyncHandler(async (req, res) => {

    const chat = await service.removeMember(
        req.user._id,
        req.params.id,
        req.params.userId
    );

    res.json(
        new ApiResponse(
            200,
            "Member removed successfully.",
            chat
        )
    );

});

/**
 * Leave group
 * DELETE /api/chats/leave/:id
 */
export const leaveGroup = asyncHandler(async (req, res) => {

    const chat = await service.leaveGroup(
        req.user._id,
        req.params.id
    );

    res.json(
        new ApiResponse(
            200,
            "Left group successfully.",
            chat
        )
    );

});

/**
 * Delete chat (private or group)
 * DELETE /api/chats/:id
 */
export const deleteChat = asyncHandler(async (req, res) => {

    const result = await service.deleteChat(
        req.user._id,
        req.params.id
    );

    res.json(
        new ApiResponse(
            200,
            "Chat deleted successfully.",
            result
        )
    );

});