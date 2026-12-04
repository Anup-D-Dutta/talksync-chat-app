import { User } from "../users/user.model.js";

export const findByEmail = (email) => {
    return User.findOne({ email });
};

export const findByUsername = (username) => {
    // case-insensitive so "Admin" and "admin" can't both exist (impersonation)
    return User.findOne({ username }).collation({ locale: "en", strength: 2 });
};

export const createUser = (data) => {
    return User.create(data);
};

export const findById = (id) => {
    return User.findById(id);
};