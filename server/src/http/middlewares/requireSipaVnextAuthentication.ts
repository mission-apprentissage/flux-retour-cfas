import * as Boom from "@hapi/boom";
import * as Sentry from "@sentry/node";
import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";

import { sipaVnextUsersDb } from "@/common/model/collections";
import { AuthContext } from "@/common/model/internal/AuthContext";
import { SIPA_VNEXT_SCOPE } from "@/common/utils/jwtUtils";
import config from "@/config";

export default function requireSipaVnextAuthentication() {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization;
      if (!header?.startsWith("Bearer ")) return next(Boom.unauthorized("Token manquant"));
      if (!config.auth.sipa.jwtSecret) return next(Boom.unauthorized("Token invalide ou expiré"));

      let decoded: string | jwt.JwtPayload;
      try {
        decoded = jwt.verify(header.slice(7), config.auth.sipa.jwtSecret, {
          issuer: config.appName,
          algorithms: ["HS256"],
        });
      } catch {
        return next(Boom.unauthorized("Token invalide ou expiré"));
      }
      if (typeof decoded === "string" || decoded.scope !== SIPA_VNEXT_SCOPE)
        return next(Boom.forbidden("Scope invalide"));

      const user = await sipaVnextUsersDb().findOne({ username: decoded.sub });
      if (!user) return next(Boom.unauthorized("Token invalide ou expiré"));
      req.user = { _id: user._id, username: user.username } as unknown as AuthContext;
      Sentry.setUser({
        segment: "sipa-vnext",
        id: user._id.toString(),
        username: user.username,
      });
      next();
    } catch (err) {
      next(err);
    }
  };
}
