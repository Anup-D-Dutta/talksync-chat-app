import { Request } from "./request.model.js";

export const createRequest = (data) =>
    Request.create(data);

export const findRequest = (sender, receiver) =>
    Request.findOne({
        sender,
        receiver,
        status: "PENDING"
    });

export const findById = (id) =>
    Request.findById(id);

export const getPendingRequests = (userId) => {

    return Request.find({
        receiver: userId,
        status: "PENDING"
    })
    .populate(
        "sender",
        "name username avatar"
    );

};

export const deleteRequest = (id) =>
    Request.findByIdAndDelete(id);

export const deleteById = (id) =>
    Request.findByIdAndDelete(id);

export const countPendingRequests = (userId) => {
    return Request.countDocuments({
        receiver: userId,
        status: "PENDING", // or "pending" depending on your model
    });
};