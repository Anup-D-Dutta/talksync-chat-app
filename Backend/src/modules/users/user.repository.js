import { User } from "./user.model.js";

export const addFriend = async (senderId, receiverId) => {

    // Add receiver to sender's friend list
    await User.findByIdAndUpdate(
        senderId,
        { $addToSet: { friends: receiverId } }
    );

    // Add sender to receiver's friend list
    await User.findByIdAndUpdate(
        receiverId,
        { $addToSet: { friends: senderId } }
    );

};

export const findById = (id) => {

    return User.findById(id)
        .select("-password");

};

export const findAll = () => {

    return User.find()
        .select("-password");

};

export const updateById = (id, data) => {

    return User.findByIdAndUpdate(
        id,
        data,
        {
            new: true,
            runValidators: true,
        }
    ).select("-password");

};

export const deleteById = (id) => {

    return User.findByIdAndDelete(id);

};

const escapeRegex = (value) =>
    value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const searchUsers = (keyword, currentUserId) => {

    const safe = escapeRegex(keyword.trim());

    return User.find({
        _id: { $ne: currentUserId },
        $or: [
            { name: { $regex: safe, $options: "i" } },
            { username: { $regex: safe, $options: "i" } },
        ],
    })
        .select("name username avatar bio")
        .limit(30)
        .lean();

};
