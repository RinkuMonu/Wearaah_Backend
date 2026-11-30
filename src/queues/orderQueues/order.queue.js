import { Queue } from "bullmq";
import redis from "../../middlewares/redis.js";

let orderQueue = {
    add: async (jobName, data) => {
        // Safe fallback mock when Redis is not running
        return { id: `mock-order-${Date.now()}` };
    }
};

if (redis) {
    orderQueue = new Queue("orderQueue", {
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

export default orderQueue;
