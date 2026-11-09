import { Router, type IRouter } from "express";
import healthRouter from "./health";
import stillroomRouter from "./stillroom";

const router: IRouter = Router();

router.use(healthRouter);
router.use(stillroomRouter);

export default router;
