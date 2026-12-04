import mongoose from "mongoose";

export const STATUS_BACKGROUNDS = [
    "linear-gradient(135deg,#6366f1,#a855f7)",
    "linear-gradient(135deg,#0ea5e9,#22d3ee)",
    "linear-gradient(135deg,#10b981,#84cc16)",
    "linear-gradient(135deg,#f43f5e,#fb923c)",
    "linear-gradient(135deg,#f59e0b,#ef4444)",
    "linear-gradient(135deg,#0f172a,#334155)",
    "linear-gradient(135deg,#db2777,#7c3aed)",
    "linear-gradient(135deg,#14b8a6,#3b82f6)",
];

export const STATUS_FONTS = ["sans", "serif", "mono", "script"];

/** A status disappears automatically 24 hours after it's posted */
export const STATUS_LIFETIME_MS = 24 * 60 * 60 * 1000;

const statusSchema = new mongoose.Schema(
    {
        user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },

        type: { type: String, enum: ["text", "image"], required: true },

        // text status
        text: { type: String, maxlength: 700, default: "" },
        background: { type: Number, min: 0, max: STATUS_BACKGROUNDS.length - 1, default: 0 },
        font: { type: String, enum: STATUS_FONTS, default: "sans" },

        // photo status
        media: {
            url: String,
            public_id: String,
            width: Number,
            height: Number,
        },
        caption: { type: String, maxlength: 300, default: "" },

        viewers: [
            {
                _id: false,
                user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
                viewedAt: { type: Date, default: Date.now },
            },
        ],

        // MongoDB deletes the document automatically at this time (TTL index)
        expiresAt: {
            type: Date,
            required: true,
            default: () => new Date(Date.now() + STATUS_LIFETIME_MS),
        },
    },
    { timestamps: true }
);

statusSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
statusSchema.index({ user: 1, createdAt: -1 });

export const Status = mongoose.model("Status", statusSchema);
