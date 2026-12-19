import { Worker } from "bullmq";
import mongoose from "mongoose";
import redis from "../../middlewares/redis.js";
import orderModal from "../../models/order.modal.js";
import walletSystemModal from "../../models/walletSystem.modal.js";
import WalletTransactionModal from "../../models/WalletTransaction.modal.js";
import { sendInvoiceEmail } from "../../service/mailsend.js";
import {
    emitAdminNotifications,
    notifyRefundProcessed,
    publishAdminNotificationSafely,
} from "../../service/adminNotification.service.js";
import { restoreOrderInventory } from "../../service/inventoryNotification.service.js";

const orderWorker = new Worker(
    "orderQueue",
    async (job) => {
        console.log("Processing job:", job.name);

        if (job.name === "order_offline_Purchase_send_mail") {
            try {
                await sendInvoiceEmail({
                    variables: job.data
                });
            } catch (err) {
                console.error("Email failed:", err.message);
                throw err;
            }
        }

        if (job.name === "order_cancelled") {
            try {
                const {
                    walletRefund,
                    upiRefund,
                    userId,
                    orderId,
                    orderNumber
                } = job.data;

                const order = await orderModal.findOneAndUpdate(
                    { _id: orderId, refundStatus: "pending" },
                    { $set: { refundStatus: "processing" } },
                    { new: true }
                );

                if (!order) {
                    console.log(`Already processed or in-progress: ${orderNumber}`);
                    return;
                }

                let walletRefundTransactionId;
                const inventorySession = await mongoose.startSession();
                inventorySession.startTransaction();
                let stockNotifications = [];
                try {
                    const inventoryOrder = await orderModal
                        .findById(orderId)
                        .session(inventorySession);

                    if (inventoryOrder) {
                        stockNotifications = await restoreOrderInventory(
                            inventoryOrder,
                            inventorySession
                        );
                    }

                    await inventorySession.commitTransaction();
                } catch (error) {
                    if (inventorySession.inTransaction()) {
                        await inventorySession.abortTransaction();
                    }
                    throw error;
                } finally {
                    await inventorySession.endSession();
                }

                if (stockNotifications.length > 0) {
                    await publishAdminNotificationSafely(
                        `inventory after cancelled order ${orderNumber}`,
                        () => emitAdminNotifications(stockNotifications)
                    );
                }

                if (walletRefund > 0) {

                    const existing = await WalletTransactionModal.findOne({
                        referenceId: orderId,
                        type: "credit",
                        reasonSource: "refund"
                    });
 
                    if (existing) {
                        console.log(`Wallet refund already done for order ${orderNumber}`);
                        walletRefundTransactionId = existing.transactionId;
                    } else {
                        const wallet = await walletSystemModal.findOneAndUpdate(
                            { ownerId: userId },
                            { $inc: { availableBalance: walletRefund } },
                            { new: true }
                        );

                        if (!wallet) {
                            throw new Error("Wallet not found during refund");
                        }

                        const [refundTransaction] = await WalletTransactionModal.create([{
                            walletId: wallet._id,
                            ownerId: userId,
                            type: "credit",
                            reasonSource: "refund",
                            description: `Refund for cancelled order ${orderNumber}`,
                            amount: walletRefund,
                            referenceId: orderId,
                            referenceModel: "Order",
                            status: "completed",
                            balanceAfter: wallet.availableBalance
                        }]);
                        walletRefundTransactionId = refundTransaction.transactionId;
                    }
                }

                if (upiRefund > 0) {
                    console.log(`Initiate PG refund: ${upiRefund} for order ${orderNumber}`);

                }

                const completedOrder = await orderModal.findOneAndUpdate(
                    { _id: orderId, refundStatus: "processing" },
                    {
                        $set: {
                            refundStatus: "completed",
                            refundedAt: new Date()
                        }
                    },
                    { new: true }
                );
                if (!completedOrder) {
                    throw new Error(`Refund completion state was not updated for ${orderNumber}`);
                }

                if (walletRefund > 0) {
                    await publishAdminNotificationSafely(
                        `wallet refund ${orderNumber}`,
                        () => notifyRefundProcessed(completedOrder, {
                            amount: walletRefund,
                            paymentMethod: "Wallet",
                            transactionId: walletRefundTransactionId,
                        })
                    );
                }

                console.log(`Refund completed for order ${orderNumber}`);

            } catch (error) {
                console.error("Error in order cancel worker:", error);
                await orderModal.updateOne(
                    { _id: job.data?.orderId },
                    { $set: { refundStatus: "pending" } }
                );

                throw error;
            }
        }
    },
    {
        connection: redis,
        concurrency: 5
    }
);


orderWorker.on("completed", job => {
    console.log(`Job ${job.id} completed`);
});

orderWorker.on("failed", (job, err) => {
    console.error(`Job ${job.id} failed`, err.message);
});