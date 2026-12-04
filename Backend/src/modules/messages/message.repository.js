import { Message } from "./message.model.js";

/**
 * Create a new message
 */
export const create = (data) => {
    return Message.create(data);
};

/**
 * Find message by ID
 */
export const findById = (messageId) => {

    return Message.findById(messageId)
        .populate("sender", "name username avatar")
        .populate("readBy", "_id")
        .populate({
            path: "replyTo",
            populate: {
                path: "sender",
                select: "name username avatar",
            },
        });

};

/**
 * Get messages of a chat with pagination
 */
export const findChatMessages = (chatId) => {

    return Message.find({
        chat: chatId,
        isDeleted: false
    })
        .populate("sender", "name username avatar")
        .populate("readBy", "_id")
        .populate({
            path: "replyTo",
            populate: {
                path: "sender",
                select: "name username avatar",
            },
        })
        .sort({
            createdAt: 1,
        });

};
/**
 * Count total messages
 */
export const countMessages = (chatId) => {

    return Message.countDocuments({
        chat: chatId,
        isDeleted: false
    });

};

/**
 * Update message
 */
export const updateById = (
    messageId,
    data
) => {

    return Message.findByIdAndUpdate(
        messageId,
        data,
        {
            new: true,
            runValidators: true,
        }
    );

};

/**
 * Soft delete message
 */
export const softDelete = (messageId) => {

    return Message.findByIdAndUpdate(
        messageId,
        {
            isDeleted: true,
            content: "This message was deleted",
            attachments: [],
        },
        {
            new: true,
        }
    );

};

/**
 * Mark message as read
 */
export const markAsRead = (
    messageId,
    userId
) => {

    return Message.findByIdAndUpdate(
        messageId,
        {
            $addToSet: {
                readBy: userId,
            },
        },
        {
            new: true,
        }
    );

};

/**
 * Delete permanently
 */
export const deleteById = (messageId) => {

    return Message.findByIdAndDelete(messageId);

};

/**
 * Get latest message of a chat
 */
export const latestMessage = (chatId) => {

    return Message.findOne({
        chat: chatId,
        isDeleted: false
    })
        .sort({
            createdAt: -1,
        })
        .populate("sender", "name username avatar");

};

export const clearChatMessages = async (chatId) => {

    return Message.updateMany(
        {
            chat: chatId,
            isDeleted: false,
        },
        {
            $set: {
                isDeleted: true,
            },
        }
    );

};