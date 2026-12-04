import mongoose from "mongoose";

import ApiError from "../../utils/ApiError.js";
import { User } from "../users/user.model.js";
import { Chat } from "../chats/chat.model.js";
import { Message } from "../messages/message.model.js";
import { Request } from "../requests/request.model.js";
import { AuditLog } from "./auditLog.model.js";
import { getOnlineUserIds, disconnectUser } from "../../sockets/chat.socket.js";
import { emitToUsers } from "../../config/socket.js";

const DAY = 24 * 60 * 60 * 1000;
const RANGES = [7, 30, 90];
const CALL_TYPES = ["videoCall", "audioCall"];
const ADMIN_USER_FIELDS = "name username email avatar role isBanned bannedAt createdAt lastActiveAt";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const safeTimeZone = (tz) => {
    try {
        if (typeof tz !== "string" || tz.length > 64) return "UTC";
        new Intl.DateTimeFormat("en-US", { timeZone: tz });
        return tz;
    } catch {
        return "UTC";
    }
};

const dayKey = (date, timeZone) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

const pctChange = (current, previous) => {
    if (!previous) return current ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
};

const escapeRegex = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const assertObjectId = (id, label = "user") => {
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, `Invalid ${label} id.`);
};

const isText = { $not: [{ $in: ["$type", CALL_TYPES] }] };
const isCall = { $in: ["$type", CALL_TYPES] };

/* ------------------------------------------------------------------ */
/* Platform stats                                                      */
/* ------------------------------------------------------------------ */

export const getStats = async ({ range, tz } = {}) => {

    const days = RANGES.includes(Number(range)) ? Number(range) : 7;
    const timezone = safeTimeZone(tz);

    const now = new Date();
    const start = new Date(now.getTime() - days * DAY);
    const prevStart = new Date(now.getTime() - 2 * days * DAY);

    const buckets = [];
    for (let i = days - 1; i >= 0; i--) buckets.push(dayKey(new Date(now.getTime() - i * DAY), timezone));

    const online = getOnlineUserIds();
    const dateKey = { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone } };

    const [
        totalUsers,
        admins,
        banned,
        userPeriods,
        signupsByDay,
        msgFacet,
        chatsTotal,
        groups,
        friendships,
        pendingRequests,
        recentSignups,
        activeByLastSeen,
    ] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ role: "ADMIN" }),
        User.countDocuments({ isBanned: true }),

        User.aggregate([
            { $match: { createdAt: { $gte: prevStart } } },
            { $group: { _id: { $cond: [{ $gte: ["$createdAt", start] }, "cur", "prev"] }, count: { $sum: 1 } } },
        ]),

        User.aggregate([
            { $match: { createdAt: { $gte: start } } },
            { $group: { _id: dateKey, count: { $sum: 1 } } },
        ]),

        Message.aggregate([
            { $match: { createdAt: { $gte: prevStart }, isDeleted: false } },
            {
                $facet: {
                    periods: [
                        {
                            $group: {
                                _id: { $cond: [{ $gte: ["$createdAt", start] }, "cur", "prev"] },
                                messages: { $sum: { $cond: [isText, 1, 0] } },
                                calls: { $sum: { $cond: [isCall, 1, 0] } },
                                talkTime: { $sum: { $cond: [isCall, { $ifNull: ["$call.duration", 0] }, 0] } },
                                senders: { $addToSet: "$sender" },
                            },
                        },
                    ],
                    byDay: [
                        { $match: { createdAt: { $gte: start } } },
                        {
                            $group: {
                                _id: dateKey,
                                messages: { $sum: { $cond: [isText, 1, 0] } },
                                calls: { $sum: { $cond: [isCall, 1, 0] } },
                                senders: { $addToSet: "$sender" },
                            },
                        },
                        { $project: { messages: 1, calls: 1, active: { $size: "$senders" } } },
                    ],
                    calls: [
                        { $match: { createdAt: { $gte: start }, type: { $in: CALL_TYPES } } },
                        { $group: { _id: { type: "$type", status: "$call.status" }, count: { $sum: 1 }, longest: { $max: "$call.duration" } } },
                    ],
                    heatmap: [
                        { $match: { createdAt: { $gte: start }, type: { $nin: CALL_TYPES } } },
                        {
                            $group: {
                                _id: {
                                    dow: { $dayOfWeek: { date: "$createdAt", timezone } },
                                    hour: { $hour: { date: "$createdAt", timezone } },
                                },
                                count: { $sum: 1 },
                            },
                        },
                    ],
                    topSenders: [
                        { $match: { createdAt: { $gte: start }, type: { $nin: CALL_TYPES } } },
                        { $group: { _id: "$sender", messages: { $sum: 1 } } },
                        { $sort: { messages: -1 } },
                        { $limit: 5 },
                    ],
                },
            },
        ]),

        Chat.countDocuments(),
        Chat.countDocuments({ isGroupChat: true }),

        User.aggregate([
            { $project: { n: { $size: { $ifNull: ["$friends", []] } } } },
            { $group: { _id: null, total: { $sum: "$n" } } },
        ]),

        Request.countDocuments({ status: "PENDING" }),

        User.find().sort({ createdAt: -1 }).limit(6).select(ADMIN_USER_FIELDS).lean(),

        User.find({ lastActiveAt: { $gte: start } }).select("_id").lean(),
    ]);

    const facet = msgFacet[0] || {};
    const period = (arr, id, empty) => arr?.find((p) => p._id === id) || empty;

    const emptyMsg = { messages: 0, calls: 0, talkTime: 0, senders: [] };
    const curMsg = period(facet.periods, "cur", emptyMsg);
    const prevMsg = period(facet.periods, "prev", emptyMsg);
    const curUsers = period(userPeriods, "cur", { count: 0 }).count;
    const prevUsers = period(userPeriods, "prev", { count: 0 }).count;

    // Active = sent something OR was online in the period
    const activeSet = new Set([
        ...curMsg.senders.map(String),
        ...activeByLastSeen.map((u) => String(u._id)),
        ...online,
    ]);

    /* Series */
    const signupMap = new Map(signupsByDay.map((d) => [d._id, d.count]));
    const msgMap = new Map((facet.byDay || []).map((d) => [d._id, d]));

    const series = buckets.map((date) => ({
        date,
        signups: signupMap.get(date) || 0,
        messages: msgMap.get(date)?.messages || 0,
        calls: msgMap.get(date)?.calls || 0,
        active: msgMap.get(date)?.active || 0,
    }));

    /* Calls */
    const calls = { total: 0, video: 0, audio: 0, completed: 0, missed: 0, rejected: 0, cancelled: 0, longest: 0, talkTime: curMsg.talkTime };
    for (const c of facet.calls || []) {
        calls.total += c.count;
        calls[c._id.type === "audioCall" ? "audio" : "video"] += c.count;
        if (calls[c._id.status] !== undefined) calls[c._id.status] += c.count;
        calls.longest = Math.max(calls.longest, c.longest || 0);
    }

    /* Heatmap Mon..Sun x 24h */
    const heatmap = Array.from({ length: 7 }, () => Array(24).fill(0));
    for (const cell of facet.heatmap || []) {
        heatmap[(cell._id.dow + 5) % 7][cell._id.hour] = cell.count;
    }

    /* Top users */
    const topIds = (facet.topSenders || []).map((t) => t._id);
    const topDocs = await User.find({ _id: { $in: topIds } }).select(ADMIN_USER_FIELDS).lean();
    const topById = new Map(topDocs.map((u) => [String(u._id), u]));

    const topUsers = (facet.topSenders || [])
        .map((t) => {
            const u = topById.get(String(t._id));
            return u ? { ...u, messages: t.messages, online: online.has(String(u._id)) } : null;
        })
        .filter(Boolean);

    return {
        range: days,
        timezone,
        generatedAt: now,

        overview: {
            totalUsers,
            newUsers: curUsers,
            onlineNow: online.size,
            activeUsers: activeSet.size,
            messages: curMsg.messages,
            calls: curMsg.calls,
            talkTime: curMsg.talkTime,
            chats: chatsTotal,
            groups,
            friendships: Math.round((friendships[0]?.total || 0) / 2),
            pendingRequests,
            admins,
            banned,
            messagesPerActiveUser: activeSet.size ? Math.round((curMsg.messages / activeSet.size) * 10) / 10 : 0,
            trends: {
                newUsers: pctChange(curUsers, prevUsers),
                messages: pctChange(curMsg.messages, prevMsg.messages),
                calls: pctChange(curMsg.calls, prevMsg.calls),
                activeUsers: pctChange(curMsg.senders.length, prevMsg.senders.length),
            },
        },

        series,
        calls,
        heatmap,
        topUsers,
        recentSignups: recentSignups.map((u) => ({ ...u, online: online.has(String(u._id)) })),
    };
};

/* ------------------------------------------------------------------ */
/* Users                                                               */
/* ------------------------------------------------------------------ */

const SORTS = {
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
    name: { name: 1 },
    active: { lastActiveAt: -1, createdAt: -1 },
};

export const listUsers = async ({ search = "", status = "all", sort = "newest", page = 1, limit = 20 } = {}) => {

    const online = getOnlineUserIds();

    const pageNum = Math.max(1, Math.min(10000, parseInt(page, 10) || 1));
    const perPage = Math.max(5, Math.min(50, parseInt(limit, 10) || 20));

    const filter = {};

    const q = String(search || "").trim().slice(0, 50);

    if (q) {
        const re = { $regex: escapeRegex(q), $options: "i" };
        filter.$or = [{ name: re }, { username: re }, { email: re }];
    }

    if (status === "banned") filter.isBanned = true;
    if (status === "admins") filter.role = "ADMIN";
    if (status === "new") filter.createdAt = { $gte: new Date(Date.now() - 7 * DAY) };
    if (status === "online") filter._id = { $in: [...online].filter((id) => mongoose.isValidObjectId(id)) };

    const [total, users] = await Promise.all([
        User.countDocuments(filter),
        User.find(filter)
            .sort(SORTS[sort] || SORTS.newest)
            .skip((pageNum - 1) * perPage)
            .limit(perPage)
            .select(`${ADMIN_USER_FIELDS} friends`)
            .lean(),
    ]);

    const ids = users.map((u) => u._id);

    const counts = await Message.aggregate([
        { $match: { sender: { $in: ids }, isDeleted: false, type: { $nin: CALL_TYPES } } },
        { $group: { _id: "$sender", count: { $sum: 1 } } },
    ]);

    const countById = new Map(counts.map((c) => [String(c._id), c.count]));

    return {
        users: users.map(({ friends, ...u }) => ({
            ...u,
            friendsCount: friends?.length || 0,
            messagesSent: countById.get(String(u._id)) || 0,
            online: online.has(String(u._id)),
        })),
        total,
        page: pageNum,
        pages: Math.max(1, Math.ceil(total / perPage)),
        limit: perPage,
    };
};

export const getUser = async (id) => {

    assertObjectId(id);

    const user = await User.findById(id).select(`${ADMIN_USER_FIELDS} friends bio`).lean();

    if (!user) throw new ApiError(404, "User not found.");

    const since = new Date(Date.now() - 14 * DAY);
    const userId = new mongoose.Types.ObjectId(String(id));

    const [msgStats, chats, groups, requestsSent, requestsReceived, daily, history] = await Promise.all([
        Message.aggregate([
            { $match: { sender: userId, isDeleted: false } },
            {
                $group: {
                    _id: null,
                    messages: { $sum: { $cond: [isText, 1, 0] } },
                    calls: { $sum: { $cond: [isCall, 1, 0] } },
                    talkTime: { $sum: { $cond: [isCall, { $ifNull: ["$call.duration", 0] }, 0] } },
                    lastMessageAt: { $max: "$createdAt" },
                },
            },
        ]),
        Chat.countDocuments({ members: userId }),
        Chat.countDocuments({ members: userId, isGroupChat: true }),
        Request.countDocuments({ sender: userId, status: "PENDING" }),
        Request.countDocuments({ receiver: userId, status: "PENDING" }),
        Message.aggregate([
            { $match: { sender: userId, createdAt: { $gte: since }, type: { $nin: CALL_TYPES } } },
            { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
        ]),
        AuditLog.find({ target: userId })
            .sort({ createdAt: -1 })
            .limit(10)
            .populate("admin", "name username")
            .lean(),
    ]);

    const dailyMap = new Map(daily.map((d) => [d._id, d.count]));
    const activity = [];
    for (let i = 13; i >= 0; i--) {
        const key = dayKey(new Date(Date.now() - i * DAY), "UTC");
        activity.push(dailyMap.get(key) || 0);
    }

    const { friends, ...rest } = user;

    return {
        ...rest,
        online: getOnlineUserIds().has(String(id)),
        friendsCount: friends?.length || 0,
        stats: {
            messagesSent: msgStats[0]?.messages || 0,
            callsMade: msgStats[0]?.calls || 0,
            talkTime: msgStats[0]?.talkTime || 0,
            lastMessageAt: msgStats[0]?.lastMessageAt || null,
            chats,
            groups,
            requestsSent,
            requestsReceived,
        },
        activity,
        history,
    };
};

/* ------------------------------------------------------------------ */
/* Admin actions                                                       */
/* ------------------------------------------------------------------ */

const cleanNote = (note) => (typeof note === "string" ? note.trim().slice(0, 300) : "");

export const setBan = async (adminId, id, banned, note) => {

    assertObjectId(id);

    if (typeof banned !== "boolean") {
        throw new ApiError(400, "\"banned\" must be true or false.");
    }

    if (String(adminId) === String(id)) {
        throw new ApiError(400, "You can't ban yourself.");
    }

    const target = await User.findById(id).select("role isBanned");

    if (!target) throw new ApiError(404, "User not found.");

    if (banned && target.role === "ADMIN") {
        throw new ApiError(400, "Remove this user's admin role before banning them.");
    }

    if (target.isBanned === banned) {
        return User.findById(id).select(ADMIN_USER_FIELDS).lean();
    }

    const updated = await User.findByIdAndUpdate(
        id,
        { $set: { isBanned: banned, bannedAt: banned ? new Date() : null } },
        { new: true }
    ).select(ADMIN_USER_FIELDS).lean();

    await AuditLog.create({
        admin: adminId,
        action: banned ? "BAN_USER" : "UNBAN_USER",
        target: id,
        note: cleanNote(note),
    });

    // Kick them out immediately (open tabs, calls)
    if (banned) disconnectUser(id);

    return updated;
};

export const setRole = async (adminId, id, role, note) => {

    assertObjectId(id);

    if (!["USER", "ADMIN"].includes(role)) {
        throw new ApiError(400, "Role must be USER or ADMIN.");
    }

    if (String(adminId) === String(id)) {
        throw new ApiError(400, "You can't change your own role. Ask another admin.");
    }

    const target = await User.findById(id).select("role isBanned");

    if (!target) throw new ApiError(404, "User not found.");

    if (role === "ADMIN" && target.isBanned) {
        throw new ApiError(400, "Unban this user before making them an admin.");
    }

    if (target.role === role) {
        return User.findById(id).select(ADMIN_USER_FIELDS).lean();
    }

    const updated = await User.findByIdAndUpdate(id, { $set: { role } }, { new: true })
        .select(ADMIN_USER_FIELDS)
        .lean();

    await AuditLog.create({
        admin: adminId,
        action: role === "ADMIN" ? "MAKE_ADMIN" : "REMOVE_ADMIN",
        target: id,
        note: cleanNote(note),
    });

    // Their app shows/hides the Admin tab right away
    emitToUsers([id], "account_updated", { role });

    return updated;
};

export const getAuditLog = async () => {

    return AuditLog.find()
        .sort({ createdAt: -1 })
        .limit(50)
        .populate("admin", "name username avatar")
        .populate("target", "name username avatar")
        .lean();
};
