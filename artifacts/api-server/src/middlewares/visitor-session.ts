import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";

declare global {
  namespace Express {
    interface Request {
      stillroomVisitorId: string;
    }
  }
}

export function visitorSession(): RequestHandler {
  return (req, res, next) => {
    const current = req.signedCookies?.stillroom_visitor;
    const visitorId =
      typeof current === "string" && current.length <= 64 ? current : randomUUID();

    if (visitorId !== current) {
      res.cookie("stillroom_visitor", visitorId, {
        signed: true,
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/api",
      });
    }

    req.stillroomVisitorId = visitorId;
    next();
  };
}
