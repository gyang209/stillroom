import { Router, type IRouter } from "express";
import healthRouter from "./health";
import stillroomRouter from "./stillroom";
import stillroomDiaryRouter from "./stillroom-diary";

const router: IRouter = Router();

router.use(healthRouter);
router.use(stillroomRouter);
router.use(stillroomDiaryRouter);

export default router;
