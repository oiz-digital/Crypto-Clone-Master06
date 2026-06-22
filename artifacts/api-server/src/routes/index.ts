import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import userRouter from "./user";
import marketRouter from "./market";
import orderRouter from "./order";
import orderbookRouter from "./orderbook";
import tradeRouter from "./trade";
import walletRouter from "./wallet";
import adminRouter from "./admin";
import adminMarketRouter from "./admin-market";
import adminWalletsRouter from "./admin-wallets";
import adminCmsRouter from "./admin-cms";
import adminMonitoringRouter from "./admin-monitoring";
import kycRouter from "./kyc";
import wsRouter from "./ws";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/v1/auth", authRouter);
router.use("/v1/user", userRouter);
router.use("/v1/market", marketRouter);
router.use("/v1/order", orderRouter);
router.use("/v1/orderbook", orderbookRouter);
router.use("/v1/trade", tradeRouter);
router.use("/v1/wallet", walletRouter);
router.use("/v1/admin", adminRouter);
router.use("/v1/admin/market", adminMarketRouter);
router.use("/v1/admin/wallets", adminWalletsRouter);
router.use("/v1/admin/cms", adminCmsRouter);
router.use("/v1/admin/monitoring", adminMonitoringRouter);
router.use("/v1/kyc", kycRouter);
router.use("/v1/ws", wsRouter);

export default router;
