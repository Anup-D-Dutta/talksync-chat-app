import mongoose from "mongoose";

import ApiError from "../../utils/ApiError.js";
import { Status, STATUS_BACKGROUNDS, STATUS_FONTS } from "./status.model.js";
import { User } from "../users/user.model.js";
import { storeMedia } from "../../utils/mediaStorage.js";
import { emitToUsers } from "../../config/socket.js";
import { SOCKET_EVENTS } from "../../sockets/events.js";

const MAX_ACTIVE_STATUSES = 30;
const PUBLIC_USER_FIELDS = "name username avatar";

const assertId = (id) => {
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, "Invalid status id.");
};

const notExpired = () => ({ expiresAt: { $gt: new Date() } });

const friendIdsOf = async (userId) => {
    const me = await User.findById(userId).select("friends").lean();
    return (me?.friends || []).map(String);
};

/** Shape sent to the client (viewer list only for the owner) */
const toClient = (status, viewerId) => {

    const own = String(status.user?._id ?? status.user) === String(viewerId);

    return {
        _id: status._id,
        type: status.type,
        text: status.text,
        background: status.background,
        font: status.font,
        media: status.media?.url ? { url: status.media.url, width: status.media.width, height: status.media.height } : null,
        caption: status.caption,
        createdAt: status.createdAt,
        expiresAt: status.expiresAt,
        viewed: own || status.viewers?.some((v) => String(v.user) === String(viewerId)),
        ...(own ? { viewCount: status.viewers?.length || 0 } : {}),
    };
};

const countActive = (userId) => Status.countDocuments({ user: userId, ...notExpired() });

const announce = async (userId, status) => {
    const friends = await friendIdsOf(userId);
    const author = await User.findById(userId).select(PUBLIC_USER_FIELDS).lean();
    emitToUsers(friends, SOCKET_EVENTS.STATUS_NEW, { user: author, statusId: status._id });
    emitToUsers([userId], SOCKET_EVENTS.STATUS_NEW, { user: author, statusId: status._id, own: true });
};

/* ------------------------------------------------------------------ */

export const createTextStatus = async (userId, { text, background, font } = {}) => {

    if (typeof text !== "string" || !text.trim()) {
        throw new ApiError(400, "Write something for your status.");
    }

    if (text.trim().length > 700) {
        throw new ApiError(400, "Status is too long (max 700 characters).");
    }

    if ((await countActive(userId)) >= MAX_ACTIVE_STATUSES) {
        throw new ApiError(400, `You can have up to ${MAX_ACTIVE_STATUSES} active statuses.`);
    }

    const bg = Number.isInteger(Number(background)) ? Number(background) : 0;

    const status = await Status.create({
        user: userId,
        type: "text",
        text: text.trim(),
        background: Math.min(Math.max(bg, 0), STATUS_BACKGROUNDS.length - 1),
        font: STATUS_FONTS.includes(font) ? font : "sans",
    });

    await announce(userId, status);

    return toClient(status, userId);
};

export const createImageStatus = async (userId, file, { caption } = {}) => {

    if (!file?.buffer?.length) {
        throw new ApiError(400, "Choose a photo for your status.");
    }

    if (typeof caption === "string" && caption.trim().length > 300) {
        throw new ApiError(400, "Caption is too long (max 300 characters).");
    }

    if ((await countActive(userId)) >= MAX_ACTIVE_STATUSES) {
        throw new ApiError(400, `You can have up to ${MAX_ACTIVE_STATUSES} active statuses.`);
    }

    // Validates the real file content; Cloudinary with local fallback
    const stored = await storeMedia(file.buffer, {
        kind: "image",
        folder: "status",
        cloudinaryOptions: { transformation: [{ width: 1440, height: 1440, crop: "limit" }] },
    });

    const status = await Status.create({
        user: userId,
        type: "image",
        media: { url: stored.url, public_id: stored.public_id, width: stored.width, height: stored.height },
        caption: typeof caption === "string" ? caption.trim() : "",
    });

    await announce(userId, status);

    return toClient(status, userId);
};

/**
 * Status feed: my statuses + friends' statuses, grouped by person.
 * Friends with unseen updates come first.
 */
export const getFeed = async (userId) => {

    const friends = await friendIdsOf(userId);
    const ids = [String(userId), ...friends].map((id) => new mongoose.Types.ObjectId(id));

    const statuses = await Status.find({ user: { $in: ids }, ...notExpired() })
        .sort({ createdAt: 1 })
        .populate("user", PUBLIC_USER_FIELDS)
        .lean();

    const groups = new Map();

    for (const s of statuses) {
        if (!s.user) continue;
        const key = String(s.user._id);
        if (!groups.has(key)) groups.set(key, { user: s.user, statuses: [] });
        groups.get(key).statuses.push(toClient(s, userId));
    }

    const mine = groups.get(String(userId)) || { user: null, statuses: [] };
    groups.delete(String(userId));

    const others = [...groups.values()].map((g) => ({
        ...g,
        unseen: g.statuses.filter((s) => !s.viewed).length,
        lastAt: g.statuses[g.statuses.length - 1].createdAt,
    }));

    const byNewest = (a, b) => new Date(b.lastAt) - new Date(a.lastAt);

    return {
        mine: mine.statuses,
        recent: others.filter((g) => g.unseen > 0).sort(byNewest),
        viewed: others.filter((g) => g.unseen === 0).sort(byNewest),
    };
};

/** Mark a friend's status as seen (only friends can see / view it) */
export const markViewed = async (userId, statusId) => {

    assertId(statusId);

    const status = await Status.findOne({ _id: statusId, ...notExpired() }).select("user viewers");

    if (!status) throw new ApiError(404, "This status is no longer available.");

    const ownerId = String(status.user);

    if (ownerId === String(userId)) return { viewed: true };

    const friends = await friendIdsOf(userId);

    if (!friends.includes(ownerId)) {
        throw new ApiError(403, "You can only view your friends' statuses.");
    }

    const already = status.viewers.some((v) => String(v.user) === String(userId));

    if (!already) {

        await Status.updateOne(
            { _id: statusId, "viewers.user": { $ne: userId } },
            { $push: { viewers: { user: userId, viewedAt: new Date() } } }
        );

        emitToUsers([ownerId], SOCKET_EVENTS.STATUS_VIEWED, {
            statusId,
            viewCount: status.viewers.length + 1,
        });
    }

    return { viewed: true };
};

/** Who viewed my status (owner only) */
export const getViewers = async (userId, statusId) => {

    assertId(statusId);

    const status = await Status.findOne({ _id: statusId, user: userId })
        .select("viewers")
        .populate("viewers.user", PUBLIC_USER_FIELDS)
        .lean();

    if (!status) throw new ApiError(404, "Status not found.");

    return (status.viewers || [])
        .filter((v) => v.user)
        .sort((a, b) => new Date(b.viewedAt) - new Date(a.viewedAt));
};

export const deleteStatus = async (userId, statusId) => {

    assertId(statusId);

    const status = await Status.findOneAndDelete({ _id: statusId, user: userId });

    if (!status) throw new ApiError(404, "Status not found.");

    const friends = await friendIdsOf(userId);
    emitToUsers([...friends, String(userId)], SOCKET_EVENTS.STATUS_DELETED, { statusId, userId });

    return { deleted: true };
};
