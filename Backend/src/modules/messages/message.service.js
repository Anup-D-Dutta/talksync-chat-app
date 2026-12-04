import mongoose from "mongoose";
import * as messageRepository from "./message.repository.js";
import * as chatRepository from "../chats/chat.repository.js";
import { Chat } from "../chats/chat.model.js";
import { Message } from "./message.model.js";
import ApiError from "../../utils/ApiError.js";
import { emitToUsers } from "../../config/socket.js";
import { SOCKET_EVENTS } from "../../sockets/events.js";
import { storeMedia } from "../../utils/mediaStorage.js";

const CALL_TYPES = ["videoCall", "audioCall"];
const MAX_MESSAGE_LENGTH = 5000;

// SECURITY: content must be a plain string of reasonable size
const cleanContent = (content) => {

    if (content === undefined || content === null) return "";

    if (typeof content !== "string") {
        throw new ApiError(400, "Message must be text.");
    }

    const text = content.trim();

    if (text.length > MAX_MESSAGE_LENGTH) {
        throw new ApiError(400, `Message is too long (max ${MAX_MESSAGE_LENGTH} characters).`);
    }

    return text;
};
const CALL_STATUSES = ["completed", "missed", "rejected", "cancelled"];

const isMember = (chat, userId) =>
    chat.members.some(
        member => (member._id ?? member).toString() === userId.toString()
    );

const getChatForMember = async (chatId, userId) => {

    if (!chatId || !mongoose.isValidObjectId(chatId)) {
        throw new ApiError(400, "A valid chatId is required.");
    }

    const chat = await chatRepository.findById(chatId);

    if (!chat) {
        throw new ApiError(404, "Chat not found.");
    }

    if (!isMember(chat, userId)) {
        throw new ApiError(403, "You are not a member of this chat.");
    }

    return chat;
};

/**
 * Send Text Message
 */
export const sendMessage = async (
    senderId,
    chatId,
    content,
    attachments = [],
    replyTo = null
) => {

    const chat = await getChatForMember(chatId, senderId);

    const text = cleanContent(content);

    // Attachments upload isn't implemented yet: never trust client-sent URLs
    attachments = [];

    if (!text) {
        throw new ApiError(400, "Message content is required.");
    }

    // A reply must point to a message in the same chat
    let replyToId = null;

    if (replyTo) {

        if (!mongoose.isValidObjectId(replyTo)) {
            throw new ApiError(400, "Invalid reply.");
        }

        const original = await Message.findOne({ _id: replyTo, chat: chatId }).select("_id");

        if (!original) {
            throw new ApiError(400, "The message you replied to doesn't exist in this chat.");
        }

        replyToId = original._id;
    }

    const message = await messageRepository.create({
        chat: chatId,
        sender: senderId,
        content: text,
        attachments,
        replyTo: replyToId,
        readBy: [senderId],
    });

    await chatRepository.updateLastMessage(chatId, message._id);

    const populatedMessage = await messageRepository.findById(message._id);

    // Send to every member's personal room so their sidebar updates
    // even when this chat isn't currently open.
    emitToUsers(chat.members, SOCKET_EVENTS.RECEIVE_MESSAGE, populatedMessage);

    return populatedMessage;
};

/**
 * Get Chat Messages
 */
export const getMessages = async (
    userId,
    chatId,
    page = 1,
    limit = 20
) => {

    await getChatForMember(chatId, userId);

    const messages = await messageRepository.findChatMessages(chatId);

    const total = messages.length;

    return {
        messages,
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
    };
};

/**
 * Edit Message
 */
export const editMessage = async (
    userId,
    messageId,
    content
) => {

    const text = cleanContent(content);

    if (!text) {
        throw new ApiError(400, "Message cannot be empty.");
    }

    if (!mongoose.isValidObjectId(messageId)) {
        throw new ApiError(400, "Invalid message id.");
    }

    const message = await messageRepository.findById(messageId);

    if (!message || message.isDeleted || CALL_TYPES.includes(message.type)) {
        throw new ApiError(404, "Message not found.");
    }

    if (message.sender._id.toString() !== userId.toString()) {
        throw new ApiError(403, "You can edit only your own messages.");
    }

    await messageRepository.updateById(messageId, {
        content: text,
        isEdited: true,
    });

    const updatedMessage = await messageRepository.findById(messageId);

    const chat = await Chat.findById(updatedMessage.chat).select("members");

    if (chat) {
        emitToUsers(chat.members, SOCKET_EVENTS.MESSAGE_EDITED, updatedMessage);
    }

    return updatedMessage;
};

/**
 * Delete Message (soft delete)
 */
export const deleteMessage = async (
    userId,
    messageId
) => {

    const message = await messageRepository.findById(messageId);

    if (!message) {
        throw new ApiError(404, "Message not found.");
    }

    if (message.sender._id.toString() !== userId.toString()) {
        throw new ApiError(403, "You can delete only your own messages.");
    }

    const deletedMessage = await messageRepository.softDelete(messageId);

    const chat = await Chat.findById(deletedMessage.chat).select("members lastMessage");

    if (chat) {

        // If the deleted message was the chat preview, fall back to the previous one
        if (chat.lastMessage?.toString() === messageId.toString()) {
            const latest = await messageRepository.latestMessage(deletedMessage.chat);
            await chatRepository.updateLastMessage(deletedMessage.chat, latest?._id || null);
        }

        emitToUsers(chat.members, SOCKET_EVENTS.MESSAGE_DELETED, {
            _id: deletedMessage._id,
            chat: deletedMessage.chat,
        });
    }

    return deletedMessage;
};

/**
 * Clear Chat
 */
export const clearChatMessages = async (
    userId,
    chatId
) => {

    const chat = await getChatForMember(chatId, userId);

    const result = await messageRepository.clearChatMessages(chatId);

    await chatRepository.updateLastMessage(chatId, null);

    emitToUsers(chat.members, SOCKET_EVENTS.CHAT_CLEARED, { chatId });

    return result;
};

/**
 * Mark a single message as read
 */
export const markAsRead = async (
    userId,
    messageId
) => {

    if (!mongoose.isValidObjectId(messageId)) {
        throw new ApiError(400, "Invalid message id.");
    }

    const message = await messageRepository.findById(messageId);

    if (!message) {
        throw new ApiError(404, "Message not found.");
    }

    // SECURITY: only members of the chat can mark its messages as read
    await getChatForMember(message.chat, userId);

    const readMessage = await messageRepository.markAsRead(messageId, userId);

    const chat = await Chat.findById(readMessage.chat).select("members");

    if (chat) {
        emitToUsers(chat.members, SOCKET_EVENTS.MESSAGE_READ, {
            chatId: readMessage.chat,
            messageIds: [messageId],
            messageId,
            userId,
        });
    }

    return readMessage;
};

/**
 * Mark every unread message in a chat as read (one request instead of N)
 */
export const markChatAsRead = async (
    userId,
    chatId
) => {

    const chat = await getChatForMember(chatId, userId);

    const unread = await Message.find({
        chat: chatId,
        isDeleted: false,
        sender: { $ne: userId },
        readBy: { $ne: userId },
    }).select("_id");

    if (!unread.length) {
        return { updated: 0 };
    }

    const messageIds = unread.map(m => m._id);

    await Message.updateMany(
        { _id: { $in: messageIds } },
        { $addToSet: { readBy: userId } }
    );

    emitToUsers(chat.members, SOCKET_EVENTS.MESSAGE_READ, {
        chatId,
        messageIds,
        userId,
    });

    return { updated: messageIds.length };
};

/**
 * Save Call Message (used by the socket call handler and the REST route)
 */
export const saveCallMessage = async (
    senderId,
    chatId,
    status,
    duration = 0,
    type = "videoCall"
) => {

    const chat = await getChatForMember(chatId, senderId);

    const message = await messageRepository.create({
        chat: chatId,
        sender: senderId,
        type: CALL_TYPES.includes(type) ? type : "videoCall",
        call: {
            status: CALL_STATUSES.includes(status) ? status : "missed",
            duration: Math.max(0, Math.round(Number(duration) || 0)),
        },
        readBy: [senderId],
    });

    await chatRepository.updateLastMessage(chatId, message._id);

    const populatedMessage = await messageRepository.findById(message._id);

    emitToUsers(chat.members, SOCKET_EVENTS.RECEIVE_MESSAGE, populatedMessage);

    return populatedMessage;
};

/**
 * Call history for the Calls tab
 */
export const getCallHistory = async (userId) => {

    const chats = await Chat.find({ members: userId }).select("_id");

    return Message.find({
        chat: { $in: chats.map(c => c._id) },
        type: { $in: CALL_TYPES },
    })
        .sort({ createdAt: -1 })
        .limit(100)
        .populate("sender", "name username avatar")
        .populate({
            path: "chat",
            select: "members isGroupChat name",
            populate: { path: "members", select: "name username avatar" },
        });
};

/* ------------------------------------------------------------------ */
/* Photos & voice messages                                             */
/* ------------------------------------------------------------------ */

/**
 * kind: "image" | "audio"  (decided by the upload middleware from the file type)
 */
export const sendMediaMessage = async (
    senderId,
    { chatId, content, replyTo, duration },
    file,
    kind
) => {

    const chat = await getChatForMember(chatId, senderId);

    if (!file?.buffer?.length) {
        throw new ApiError(400, "File is required.");
    }

    if (kind !== "image" && kind !== "audio") {
        throw new ApiError(400, "Unsupported file type.");
    }

    const caption = kind === "image" ? cleanContent(content) : "";

    let replyToId = null;

    if (replyTo) {
        if (!mongoose.isValidObjectId(replyTo)) throw new ApiError(400, "Invalid reply.");
        const original = await Message.findOne({ _id: replyTo, chat: chatId }).select("_id");
        if (!original) throw new ApiError(400, "The message you replied to doesn't exist in this chat.");
        replyToId = original._id;
    }

    // Cloudinary first, this server as a fallback (see utils/mediaStorage.js)
    const result = await storeMedia(file.buffer, {
        kind,
        folder: kind === "image" ? "chat/images" : "chat/voice",
        cloudinaryOptions: kind === "image"
            ? { transformation: [{ width: 2048, height: 2048, crop: "limit" }] }
            : {},
    });

    const seconds = Number(result.duration ?? duration);

    const message = await messageRepository.create({
        chat: chatId,
        sender: senderId,
        type: kind,
        content: caption,
        attachments: [{
            public_id: result.public_id,
            url: result.url,
            type: kind,
            name: (file.originalname || "").slice(0, 120),
            size: result.bytes || file.size,
            width: result.width,
            height: result.height,
            duration: Number.isFinite(seconds) ? Math.min(Math.max(seconds, 0), 600) : undefined,
        }],
        replyTo: replyToId,
        readBy: [senderId],
    });

    await chatRepository.updateLastMessage(chatId, message._id);

    const populatedMessage = await messageRepository.findById(message._id);

    emitToUsers(chat.members, SOCKET_EVENTS.RECEIVE_MESSAGE, populatedMessage);

    return populatedMessage;
};

/* ------------------------------------------------------------------ */
/* Reactions                                                           */
/* ------------------------------------------------------------------ */

// A single emoji (with optional skin tone / ZWJ sequence), nothing else
const SINGLE_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\u{FE0F}|\p{Emoji_Modifier}|\u{200D}\p{Extended_Pictographic})*$/u;

/**
 * Toggle a reaction. Each user has at most one reaction per message:
 * same emoji again → removed, different emoji → replaced.
 */
export const reactToMessage = async (userId, messageId, emoji) => {

    if (!mongoose.isValidObjectId(messageId)) {
        throw new ApiError(400, "Invalid message id.");
    }

    if (typeof emoji !== "string" || emoji.length > 16 || !SINGLE_EMOJI.test(emoji)) {
        throw new ApiError(400, "Reaction must be a single emoji.");
    }

    const message = await Message.findById(messageId).select("chat reactions isDeleted type");

    if (!message || message.isDeleted) {
        throw new ApiError(404, "Message not found.");
    }

    const chat = await getChatForMember(message.chat, userId);

    const mine = message.reactions.find((r) => r.user.toString() === userId.toString());

    message.reactions = message.reactions.filter((r) => r.user.toString() !== userId.toString());

    if (!mine || mine.emoji !== emoji) {
        message.reactions.push({ user: userId, emoji });
    }

    await message.save();

    const payload = {
        messageId: message._id,
        chatId: message.chat,
        reactions: message.reactions,
    };

    emitToUsers(chat.members, SOCKET_EVENTS.MESSAGE_REACTED, payload);

    return payload;
};
