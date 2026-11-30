import { createBullBoard } from "@bull-board/api";
import { BullMQAdapter } from "@bull-board/api/bullMQAdapter";
import { ExpressAdapter } from "@bull-board/express";
import productQueue from "../queues/productQueues/product.queue.js";
import orderQueue from "../queues/orderQueues/order.queue.js";
import redis from "../middlewares/redis.js";

export const setupBullBoard = (app) => {
    // Only setup BullBoard when redis is enabled
    if (!redis || process.env.REDIS_ENABLED !== "true") {
        return;
    }

    try {
        const serverAdapter = new ExpressAdapter();
        serverAdapter.setBasePath("/admin/queues");

        createBullBoard({
            queues: [
                new BullMQAdapter(productQueue),
                new BullMQAdapter(orderQueue)
            ],
            serverAdapter
        });

        app.use("/admin/queues", serverAdapter.getRouter());
    } catch (err) {
        console.warn("⚠️ BullBoard setup skipped:", err.message);
    }
};
