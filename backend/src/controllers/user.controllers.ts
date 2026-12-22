import { reviewerCode, reviewRole, reviewShopId } from "../services/play-review.service.js";
import { deleteVendorImage } from "../libs/cloudinary.js";
import { Request, Response } from "express"
import { z } from "zod"
// import { UserSchema } from "../generated/zod/index.js";
import { UserSchema } from "../generated/zod/index.js";
import { db } from "../libs/db.js";
import { clearOtpSessionCookie, otpSessionHashFromRequest } from "../libs/otp-session.js";
import jwt from "jsonwebtoken"
import dotenv from "dotenv"


dotenv.config()



export const signupController = async (req: Request, res: Response) => {
  try {

    const signup = UserSchema.omit({
      id: true,
      createdAt: true,
      updatedAt: true,
    })

    const validateBody = signup.safeParse(req.body)
    // console.log(validateBody.error?.issues);

    if (!validateBody.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: validateBody.error.flatten().fieldErrors,
      });
    }


    const { name, phone, role, address } = validateBody.data;
    if (reviewRole(phone)) {
      return res.status(409).json({ success: false, message: "Use login for this account." });
    }

    // console.log("Before check the users:")

    // -----------------------------------------------------------------------
    // OTP VERIFICATION GUARD (SIGNUP)
    // -----------------------------------------------------------------------
    // Check if there is a verified OTP for this phone + purpose (SIGNUP)
    // that hasn't been used (consumed) yet, issued to this OTP session.
    const sessionId = otpSessionHashFromRequest(req);
    const verifiedOtp = sessionId ? await db.otpVerification.findFirst({
      where: {
        phone,
        purpose: "SIGNUP",
        sessionId,
        isVerified: true,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    }) : null;

    if (!verifiedOtp) {
      return res.status(403).json({
        success: false,
        message: "Phone number is not verified. Please verify OTP first.",
      });
    }

    // Check for existing user
    const existingUser = await db.user.findUnique({
      where: { phone },
    });

    // console.log("After checking the user")

    if (existingUser) {
      return res.status(404).json({
        message: "User already exists!",
        success: false
      })
    }
    // hash the password
    // const hashedPass = await bcrypt.hash(password,10);

    const newUser = await db.user.create({
      data: {
        name,
        phone,
        role,
        address
      }
    })

    // Consume the OTP so it can't be used again to register the same phone
    // (though the DB unique constraint on phone prevents this anyway).
    await db.otpVerification.delete({ where: { id: verifiedOtp.id } });
    clearOtpSessionCookie(res);

    if (!newUser) {
      return res.status(500).json({
        message: "Something went worng while creating new user!",
        success: false
      })
    }

    const token = jwt.sign({ id: newUser.id }, process.env.JWT_SECRET as string, { expiresIn: '60d' })

    res.cookie("token", token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      expires: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
    })


    res.status(201).json({
      message: "User created successfully",
      success: true,
      user: {
        id: newUser.id,
        name: newUser.name,
        phone: newUser.phone,
        role: newUser.role,
        address: newUser.address
      }
    })

  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
}

export const loginController = async (req: Request, res: Response) => {
  try {
    // console.log("Backend is hit by frontend")
    const login = UserSchema.omit({
      id: true,
      name: true,
      role: true,
      address: true,
      createdAt: true,
      updatedAt: true,
    })

    const validateBody = login.safeParse(req.body)
    if (!validateBody.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: validateBody.error.flatten().fieldErrors,
      });
    }

    const { phone } = validateBody.data;
    const reviewer = reviewRole(phone);
    if (reviewer === "VENDOR" && !reviewShopId) {
      return res.status(503).json({ success: false, message: "Review shop unavailable." });
    }
    const reviewCode = reviewerCode(phone, "LOGIN");
    const sessionId = otpSessionHashFromRequest(req);
    const verifiedOtp = sessionId ? await db.otpVerification.findFirst({
      where: {
        phone,
        purpose: "LOGIN",
        sessionId,
        ...(reviewCode ? { code: reviewCode } : {}),
        isVerified: true,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    }) : null;

    if (!verifiedOtp) {
      return res.status(403).json({
        success: false,
        message: "Phone number is not verified. Please verify OTP first.",
      });
    }

    const include = { vendor: { select: { id: true } } };
    let user = await db.user.findUnique({ where: { phone }, include });
    const isReviewShop = user?.vendor?.id === reviewShopId;
    if (user && ((reviewer && user.role !== reviewer) ||
        isReviewShop !== (reviewer === "VENDOR"))) {
      return res.status(403).json({ success: false, message: "Review account unavailable." });
    }
    if (!user && reviewer) {
      // Nested creation is atomic. Never upsert over an unrelated account.
      user = await db.user.create({
        data: {
          name: reviewer === "VENDOR" ? "Google Vendor Reviewer" : "Google Reviewer",
          phone,
          role: reviewer,
          address: "Test Address, India",
          ...(reviewer === "VENDOR" && reviewShopId ? {
            vendor: { create: {
              id: reviewShopId,
              businessName: "OAaGaya Review Shop",
              businessPhone: phone,
            } },
          } : {}),
        },
        include,
      });
    }

    if (!user) {
      return res.status(404).json({
        message: "User doesn't exist! Please create a new account!",
        success: false,
      })
    }

    // OTP consumed on successful login
    await db.otpVerification.delete({ where: { id: verifiedOtp.id } });
    clearOtpSessionCookie(res);

    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET as string, { expiresIn: '60d' });

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: "strict",
      expires: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000)
    })

    return res.status(200).json({
      message: "Login successful",
      success: true,
      user: {
        id: user.id,
        phone: user.phone,
        name: user.name,
        role: user.role,
        address: user.address
      }
    })
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
}

export const logoutController = async (req: Request, res: Response) => {
  try {
    res.clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: "strict",
      path: "/",
      expires: new Date(0)
    })

    res.status(200).json({
      message: "User logout successfully!",
      success: true,
    })

  } catch (error: any) {
    console.log("Error while loging out: ", error.message)
    return res.status(500).json({
      message: error.message,
      success: false,
    })
  }
}

export const currentUserController = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(404).json({
        message: "Unauthorize",
        success: false
      })
    }
    return res.status(200).json({
      message: "User data fetched successfully!",
      success: true,
      user: user
    })
  } catch (error: any) {
    console.log("Error in curr controller: ", error.message)
    return res.status(500).json({
      message: "Internal server error",
      success: false,
    })
  }
}

// Customer / user edits their own profile. Only name and address are editable;
// the phone number is the unique login identity (there is no password) and role
// is fixed, so both are intentionally left out of the update.
const UpdateUserProfileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters long").optional(),
  address: z.string().trim().min(2, "Address must be at least 2 characters long").optional(),
})

export const updateProfileController = async (req: Request, res: Response) => {
  try {
    const user = req.user
    if (!user) {
      return res.status(401).json({
        message: "Unauthorized",
        success: false,
      })
    }

    const validateBody = UpdateUserProfileSchema.safeParse(req.body)
    if (!validateBody.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        fieldErrors: validateBody.error.flatten().fieldErrors,
      })
    }

    const { name, address } = validateBody.data
    const data: { name?: string; address?: string } = {}
    if (name !== undefined) data.name = name
    if (address !== undefined) data.address = address

    if (Object.keys(data).length === 0) {
      return res.status(400).json({
        message: "No fields to update",
        success: false,
      })
    }

    const updatedUser = await db.user.update({
      where: { id: user.id },
      data,
      select: { id: true, name: true, phone: true, role: true, address: true },
    })

    // if update profile fails
    if(!updatedUser){
      return res.status(500).json({
        message:"Something went wrong while updating the profile",
        success: false
      })
    }

    return res.status(200).json({
      message: "Profile updated successfully!",
      success: true,
      user: updatedUser,
    })
  } catch (error: any) {
    console.log("Error updating user profile: ", error.message)
    return res.status(500).json({
      message: "Internal server error",
      success: false,
    })
  }
}

export const deleteAccount = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({
        message: "Unauthorized",
        success: false,
      });
    }

    const existingUser = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, phone: true, vendor: { select: { image: true } } },
    });

    if (!existingUser) {
      return res.status(404).json({
        message: "User not found",
        success: false,
      });
    }

    const sessionId = otpSessionHashFromRequest(req);
    const verifiedOtp = sessionId ? await db.otpVerification.findFirst({
      where: {
        phone: existingUser.phone,
        purpose: "DELETE_ACCOUNT",
        sessionId,
        isVerified: true,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    }) : null;

    if (!verifiedOtp) {
      return res.status(403).json({
        success: false,
        message: "Phone number is not verified. Please verify OTP before deleting the account.",
      });
    }

    // Keep the database reference for retries if Cloudinary is unavailable.
    const image = existingUser.vendor?.image;
    if (image) await deleteVendorImage(image);

    await db.$transaction(async (tx) => {
      await tx.otpVerification.delete({
        where: { id: verifiedOtp.id, isVerified: true, expiresAt: { gt: new Date() } },
      });
      await tx.otpVerification.deleteMany({ where: { phone: existingUser.phone } });
      // Do not orphan a replacement image uploaded during deletion.
      await tx.user.delete({
        where: {
          id: existingUser.id,
          vendor: existingUser.vendor ? { is: { image } } : { is: null },
        },
      });
    });

    res.clearCookie("token", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      expires: new Date(0),
    });
    clearOtpSessionCookie(res);

    return res.status(200).json({
      message: "Account deleted successfully",
      success: true,
    });
  } catch (error: any) {
    console.error("Account deletion failed");
    return res.status(500).json({
      message: "Internal server error",
      success: false,
    });
  }
}