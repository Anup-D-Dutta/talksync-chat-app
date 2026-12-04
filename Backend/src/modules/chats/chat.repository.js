import { Chat } from "./chat.model.js";

// SECURITY: other users' email, friend list and role must not be exposed
const PUBLIC_USER_FIELDS = "name username avatar bio lastActiveAt";

/**
 * Create a new chat
 */
export const create = (data) => {
    return Chat.create(data);
};

/**
 * Find chat by ID
 */
export const findById = (chatId) => {
    return Chat.findById(chatId)
        .populate("members", PUBLIC_USER_FIELDS)
        .populate("admin", PUBLIC_USER_FIELDS)
        .populate({
            path: "lastMessage",
            populate: {
                path: "sender",
                select: "name username avatar",
            },
        });
};

/**
 * Find one-to-one chat
 */
export const findPrivateChat = (user1, user2) => {
    return Chat.findOne({
        isGroupChat: false,
        members: {
            $all: [user1, user2],
        },
    });
};

/**
 * Find group chat
 */
export const findGroupChat = (chatId) => {
    return Chat.findOne({
        _id: chatId,
        isGroupChat: true,
    })
        .populate("members", PUBLIC_USER_FIELDS)
        .populate("admin", PUBLIC_USER_FIELDS);
};

/**
 * Get all chats of a user
 */
export const findUserChats = (userId) => {
    return Chat.find({
        members: userId,
    })
        .populate("members", PUBLIC_USER_FIELDS)
        .populate("admin", PUBLIC_USER_FIELDS)
        .populate({
            path: "lastMessage",
            populate: {
                path: "sender",
                select: "name username avatar",
            },
        })
        .sort({
            updatedAt: -1,
        });
};

/**
 * Update chat
 */
export const updateById = (chatId, data) => {
    return Chat.findByIdAndUpdate(
        chatId,
        data,
        {
            new: true,
            runValidators: true,
        }
    );
};

/**
 * Delete chat
 */
export const deleteById = (chatId) => {
    return Chat.findByIdAndDelete(chatId);
};

/**
 * Add members
 */
export const addMembers = (chatId, members) => {
    return Chat.findByIdAndUpdate(
        chatId,
        {
            $addToSet: {
                members: {
                    $each: members,
                },
            },
        },
        {
            new: true,
        }
    );
};

/**
 * Remove member
 */
export const removeMember = (chatId, memberId) => {
    return Chat.findByIdAndUpdate(
        chatId,
        {
            $pull: {
                members: memberId,
            },
        },
        {
            new: true,
        }
    );
};

/**
 * Leave group
 */
export const leaveGroup = (chatId, userId) => {
    return Chat.findByIdAndUpdate(
        chatId,
        {
            $pull: {
                members: userId,
            },
        },
        {
            new: true,
        }
    );
};

/**
 * Rename group
 */
export const renameGroup = (chatId, name) => {
    return Chat.findByIdAndUpdate(
        chatId,
        {
            name,
        },
        {
            new: true,
        }
    );
};

/**
 * Update last message
 */
export const updateLastMessage = (chatId, messageId) => {
    return Chat.findByIdAndUpdate(
        chatId,
        {
            lastMessage: messageId,
        },
        {
            new: true,
        }
    );
};