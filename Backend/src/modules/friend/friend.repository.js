import { User } from "../users/user.model.js";

/**
 * Accepted friend requests are deleted after acceptance and the
 * friendship is stored on the User document (user.friends), so the
 * friend list must be read from there.
 */
export const findFriends = async (userId) => {

    const user = await User.findById(userId)
        .select("friends")
        .populate("friends", "name username avatar bio lastActiveAt");

    return user?.friends ?? [];

};
