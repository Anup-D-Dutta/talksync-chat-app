import asyncHandler from "../../utils/asyncHandler.js";
import { mediaKind } from "../../middlewares/upload.middleware.js";
import ApiResponse from "../../utils/ApiResponse.js";
import * as service from "./message.service.js";

/**
 * Send Message
 * POST /api/messages
 */
export const sendMessage = asyncHandler(async (req, res) => {

    const {
        chatId,
        content,
        replyTo
    } = req.body;

    const message = await service.sendMessage(
        req.user._id,
        chatId,
        content,
        req.files || [],
        replyTo
    );

    res.status(201).json(
        new ApiResponse(
            201,
            "Message sent successfully.",
            message
        )
    );

});

/**
 * Get Chat Messages
 * GET /api/messages/chat/:chatId
 */
export const getMessages = asyncHandler(async (req, res) => {

    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;

    const data = await service.getMessages(
        req.user._id,
        req.params.chatId,
        page,
        limit
    );

    res.json(
        new ApiResponse(
            200,
            "Messages fetched successfully.",
            data
        )
    );

});

/**
 * Edit Message
 * PUT /api/messages/:id
 */
export const editMessage = asyncHandler(async (req, res) => {

    const message = await service.editMessage(
        req.user._id,
        req.params.id,
        req.body.content
    );

    res.json(
        new ApiResponse(
            200,
            "Message updated successfully.",
            message
        )
    );

});

/**
 * Delete Message
 * DELETE /api/messages/:id
 */
export const deleteMessage = asyncHandler(async (req, res) => {

    const message = await service.deleteMessage(
        req.user._id,
        req.params.id
    );

    res.json(
        new ApiResponse(
            200,
            "Message deleted successfully.",
            message
        )
    );

});

/**
 * Clear Chat Messages
 * DELETE /api/messages/chat/:chatId/clear
 */
/**
 * Clear all messages in a chat
 * DELETE /api/messages/chat/:chatId/clear
 */
export const clearChatMessages = asyncHandler(
    async (req, res) => {

        const result =
            await service.clearChatMessages(
                req.user._id,
                req.params.chatId
            );

        res.json(
            new ApiResponse(
                200,
                "Chat cleared successfully.",
                result
            )
        );

    }
);

/**
 * Mark Message As Read
 * PUT /api/messages/read/:id
 */
export const markAsRead = asyncHandler(async (req, res) => {

    const message = await service.markAsRead(
        req.user._id,
        req.params.id
    );

    res.json(
        new ApiResponse(
            200,
            "Message marked as read.",
            message
        )
    );

});

/**
 * Save Call Message
 * POST /api/messages/call
 */
export const saveCallMessage = asyncHandler(async (req, res) => {

    const {
        chatId,
        type,
        status,
        duration,
    } = req.body;

    const message = await service.saveCallMessage(

        req.user._id,

        chatId,

        status,

        duration,

        type,

    );

    res.status(201).json(

        new ApiResponse(
            201,
            "Call message saved successfully.",
            message
        )

    );

});
/**
 * Mark all messages in a chat as read
 * PUT /api/messages/chat/:chatId/read
 */
export const markChatAsRead = asyncHandler(async (req, res) => {

    const result = await service.markChatAsRead(
        req.user._id,
        req.params.chatId
    );

    res.json(
        new ApiResponse(200, "Chat marked as read.", result)
    );

});

/**
 * Call history
 * GET /api/messages/calls
 */
export const getCallHistory = asyncHandler(async (req, res) => {

    const calls = await service.getCallHistory(req.user._id);

    res.json(
        new ApiResponse(200, "Call history fetched.", calls)
    );

});

/**
 * Send a photo or voice message (multipart/form-data)
 * POST /api/messages/media   fields: file, chatId, content?, replyTo?, duration?
 */
export const sendMediaMessage = asyncHandler(async (req, res) => {

    const message = await service.sendMediaMessage(
        req.user._id,
        req.body || {},
        req.file,
        mediaKind(req.file?.mimetype)
    );

    res.status(201).json(
        new ApiResponse(201, "Message sent.", message)
    );

});

/**
 * React to a message
 * PUT /api/messages/:id/reactions   body: { emoji }
 */
export const reactToMessage = asyncHandler(async (req, res) => {

    const result = await service.reactToMessage(
        req.user._id,
        req.params.id,
        req.body?.emoji
    );

    res.json(
        new ApiResponse(200, "Reaction updated.", result)
    );

});
