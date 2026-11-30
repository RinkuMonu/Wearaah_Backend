import { Queue } from "bullmq";
import redis from "../middlewares/redis.js";

let deadQueue = {
    add: async () => {}
};

if (redis) {
    deadQueue = new Queue("deadQueue", {
        connection: redis
    });
}

export default deadQueue;
