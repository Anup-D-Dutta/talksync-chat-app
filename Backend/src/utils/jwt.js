// src/utils/jwt.js

import jwt from "jsonwebtoken";
import { ENV } from "../config/env.js";
import { User } from "../modules/users/user.model.js";

export const generateToken = (userId) => {
    return jwt.sign(
        { userId: userId.toString() },
        ENV.JWT_SECRET,
        {
            algorithm: "HS256",
            expiresIn: "7d",
        }
    );
};

// SECURITY: pin the algorithm so forged tokens (e.g. "alg": "none") are rejected
export const verifyToken = (token) => {
    return jwt.verify(token, ENV.JWT_SECRET, { algorithms: ["HS256"] });
};


export const verifyTokenMiddleware = async (req, res, next) => {

    try {

        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                message: "Unauthorized"
            });
        }

        const token = authHeader.split(" ")[1];

        const decoded = verifyToken(token);

        req.user = await User.findById(decoded.userId).select("-password");

        if (!req.user) {
            return res.status(401).json({ message: "Unauthorized" });
        }

        next();

    } catch (err) {

        return res.status(401).json({
            message: "Invalid token"
        });

    }

};