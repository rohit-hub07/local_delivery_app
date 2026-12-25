import type { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import dotenv from "dotenv";
import { db } from "../libs/db.js";
dotenv.config();

interface CustomJwt {
  id: string;
}

export const isAuthenticated = async (req: Request, res: Response, next: NextFunction) => {
  const token = req.cookies?.token;
  if (!token) {
    return res.status(401).json({ message: "No token" });
  }

  let decode: CustomJwt;
  try {
    decode = jwt.verify(token, process.env.JWT_SECRET as string) as CustomJwt;
  } catch {
    return res.status(401).json({ message: "Invalid token" });
  }

  const user = await db.user.findUnique({
    where: { id: decode.id },
    select: {
      id: true,
      name: true,
      role: true,
      phone: true,
      address: true,
      email: true,
      emailVerified: true,
    },
  });

  if (!user) {
    return res.status(401).json({ message: "User not found" });
  }

  req.user = user;
  return next();
};
