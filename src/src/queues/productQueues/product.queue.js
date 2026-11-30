import { Queue } from "bullmq";
import redis from "../../middlewares/redis.js";

let productQueue = {
    add: async (jobName, data) => {
        // Safe fallback mock when Redis is not running
        return { id: `mock-product-${Date.now()}` };
    }
};

if (redis) {
    productQueue = new Queue("productQueue", {
        connection: redis,
        defaultJobOptions: {
            removeOnComplete: 50,
            removeOnFail: 50,
            attempts: 3,
            backoff: {
                type: "exponential",
                delay: 3000
            }
        }
    });
}

export default productQueue;
