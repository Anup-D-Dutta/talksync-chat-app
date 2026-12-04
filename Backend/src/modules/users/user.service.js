import mongoose from "mongoose";
import { User } from "./user.model.js";
import { Chat } from "../chats/chat.model.js";
import * as repository from "./user.repository.js";
import ApiError from "../../utils/ApiError.js";
import { uploadAvatar } from "../../utils/uploadAvatar.js";
import { Request } from "../requests/request.model.js";

export const getProfile = async (userId) => {

    const user = await repository.findById(userId);

    if (!user) {
        throw new ApiError(404, "User not found");
    }

    return user;

};

/**
 * Search users and tell the UI the relationship with each one:
 * isFriend, requestSent (I sent one), requestReceived (they sent one).
 */
export const searchUsers = async (keyword, currentUserId) => {

    // Limit search text length (prevents slow regex queries)
    keyword = String(keyword || "").slice(0, 50);

    const [users, me, pending] = await Promise.all([
        repository.searchUsers(keyword, currentUserId),
        repository.findById(currentUserId),
        Request.find({
            status: "PENDING",
            $or: [
                { sender: currentUserId },
                { receiver: currentUserId },
            ],
        }).lean(),
    ]);

    const friendIds = new Set((me?.friends || []).map(String));

    const sentTo = new Set(
        pending
            .filter(r => r.sender.toString() === currentUserId.toString())
            .map(r => r.receiver.toString())
    );

    const receivedFrom = new Map(
        pending
            .filter(r => r.receiver.toString() === currentUserId.toString())
            .map(r => [r.sender.toString(), r._id])
    );

    return users.map(user => {

        const id = user._id.toString();

        return {
            ...user,
            isFriend: friendIds.has(id),
            requestSent: sentTo.has(id),
            requestReceived: receivedFrom.has(id),
            requestId: receivedFrom.get(id) || null,
        };

    });

};

const MAX_PINS = 5;

/** Pin / unpin a chat for this user. Returns the new list of pinned chat ids. */
export const togglePin = async (userId, chatId) => {

    if (!mongoose.isValidObjectId(chatId)) {
        throw new ApiError(400, "Invalid chat id.");
    }

    const isMember = await Chat.exists({ _id: chatId, members: userId });

    if (!isMember) {
        throw new ApiError(404, "Chat not found.");
    }

    const user = await User.findById(userId).select("pinnedChats");

    const pinned = (user.pinnedChats || []).map(String);

    if (pinned.includes(String(chatId))) {
        user.pinnedChats = user.pinnedChats.filter((id) => String(id) !== String(chatId));
    } else {
        if (pinned.length >= MAX_PINS) {
            throw new ApiError(400, `You can pin up to ${MAX_PINS} chats.`);
        }
        user.pinnedChats.unshift(chatId);
    }

    await user.save();

    return user.pinnedChats.map(String);
};

export const updateProfile = async (userId, { name, bio } = {}) => {

    // Only name and bio can be changed here (never email, role, friends…)
    const data = {};

    if (typeof name === "string") {
        if (!name.trim()) throw new ApiError(400, "Name cannot be empty.");
        if (name.trim().length > 50) throw new ApiError(400, "Name is too long (max 50 characters).");
        data.name = name.trim();
    }

    if (typeof bio === "string") {
        data.bio = bio.trim().slice(0, 140);
    }

    return repository.updateById(userId, data);

};

export const updateAvatar = async (
    userId,
    file
) => {

    if (!file) {
        throw new ApiError(400, "Avatar is required.");
    }

    const user = await repository.findById(userId);

    if (!user) {
        throw new ApiError(404, "User not found.");
    }

    const avatar = await uploadAvatar(file.path);

    return repository.updateById(
        userId,
        { avatar }
    );

};
