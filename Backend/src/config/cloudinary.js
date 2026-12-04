import { v2 as cloudinary } from "cloudinary";
import { ENV } from "./env.js";

cloudinary.config({
    cloud_name: ENV.CLOUDINARY_CLOUD_NAME,
    api_key: ENV.CLOUDINARY_API_KEY,
    api_secret: ENV.CLOUDINARY_API_SECRET,
});

(async () => {
    try {
        const result = await cloudinary.api.ping();
        console.log("Cloudinary Connected:", result);
    } catch (err) {
        console.error("Cloudinary Error:", err);
    }
})();

export default cloudinary;