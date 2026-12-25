import { create } from "zustand"
import { persist, createJSONStorage } from "zustand/middleware"
import AsyncStorage from "@react-native-async-storage/async-storage";
import { axiosInstance } from "../../api/axios"
import { useVendorContextStore } from "./VendorContext"
import { useSocketStore } from "../websocket/WebSocketStore";
import { registerPushToken, unregisterPushToken } from "../../services/registerForPushToken";

export type LoginTypes = {
  phone: string
  password: string
}

export type SignupTypes = {
  name: string,
  phone: string,
  email: string,
  role: string,
  address: string,
  password: string,
  confirmPassword: string
}

export type UpdateProfileTypes = {
  name?: string,
  address?: string
}

export enum RoleTypes {
  VENDOR = "VENDOR",
  CUSTOMER = "CUSTOMER"
}

type User = {
  id: string,
  name: string,
  role: RoleTypes,
  phone: string,
  address: string,
  email?: string | null,
  emailVerified?: boolean,
}

interface AuthApiResponse {
  message: string,
  success: boolean,
  user: User
}

interface AuthState {
  user: User | null,
  authUser: () => Promise<any>
  login: (credentials: LoginTypes) => Promise<any>
  signup: (credentials: SignupTypes) => Promise<any>
  updateProfile: (data: UpdateProfileTypes) => Promise<any>
  logout: () => Promise<any>
  deleteAccount: () => Promise<any>
  verifyEmail: (token: string) => Promise<any>
  resendVerification: () => Promise<any>
  forgotPassword: (phone: string) => Promise<any>
  resetPassword: (token: string, password: string, confirmPassword: string) => Promise<any>
  requestAccountDeletion: () => Promise<any>
  confirmAccountDeletion: (token: string) => Promise<any>
  requestAccountSetup: (phone: string, email: string) => Promise<any>
  completeAccountSetup: (token: string, password: string, confirmPassword: string) => Promise<any>
}

const errorMessage = (error: any, fallback: string) =>
  error?.response?.data?.message ?? error?.response?.data?.error ?? error?.message ?? fallback;

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      authUser: async () => {
        try {
          const res = await axiosInstance.get<AuthApiResponse>("/auth/me")
          if (res.data.user) {
            useVendorContextStore.getState().resetVendorProfile()
            set({ user: res.data.user })
            await registerPushToken();
          }
          return res.data;
        } catch (error: any) {
          useVendorContextStore.getState().resetVendorProfile()
          set({ user: null });
          throw new Error(errorMessage(error, "Authentication failed"));
        }
      },
      login: async (credentials: LoginTypes) => {
        try {
          const res = await axiosInstance.post("/auth/login", {
            phone: credentials.phone,
            password: credentials.password,
          })
          if (res.data.user) {
            useVendorContextStore.getState().resetVendorProfile()
            set({ user: res.data.user })
            await registerPushToken()
          }
          return res.data
        } catch (error: any) {
          set({ user: null });
          throw new Error(errorMessage(error, "Login failed"));
        }
      },

      signup: async (credentials: SignupTypes) => {
        try {
          const res = await axiosInstance.post("/auth/signup", {
            name: credentials.name,
            phone: credentials.phone,
            email: credentials.email,
            role: credentials.role,
            address: credentials.address,
            password: credentials.password,
            confirmPassword: credentials.confirmPassword,
          })

          if (res.data.user) {
            useVendorContextStore.getState().resetVendorProfile()
            set({ user: res.data.user })
            await registerPushToken();
          }
          return res.data
        } catch (error: any) {
          set({ user: null });
          throw new Error(errorMessage(error, "Signup failed"));
        }
      },

      updateProfile: async (data: UpdateProfileTypes) => {
        try {
          const res = await axiosInstance.patch("/auth/update-profile", data)
          if (res.data.user) {
            set({ user: res.data.user })
          }
          return res.data
        } catch (error: any) {
          throw new Error(errorMessage(error, "Failed to update profile"));
        }
      },

      logout: async () => {
        try {
          await unregisterPushToken();
          const res = await axiosInstance.post("/auth/logout")
          if (res.data.success) {
            useVendorContextStore.getState().resetVendorProfile()
            set({ user: null })
            useSocketStore.getState().disconnectSocket()
            return res.data
          }
        } catch (error: any) {
          throw new Error(errorMessage(error, "Logout failed"));
        } finally {
          await AsyncStorage.removeItem("auth-storage");
          useVendorContextStore.getState().resetVendorProfile()
          useSocketStore.getState().disconnectSocket()
          set({ user: null });
        }
      },

      deleteAccount: async () => {
        useVendorContextStore.getState().resetVendorProfile();
        useSocketStore.getState().disconnectSocket();
        await AsyncStorage.removeItem("auth-storage");
        set({ user: null });
      },

      verifyEmail: async (token: string) => {
        try {
          const res = await axiosInstance.post("/auth/verify-email", { token });
          if (res.data.success) {
            set((state) => state.user ? { user: { ...state.user, emailVerified: true } } : state);
          }
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Email verification failed"));
        }
      },

      resendVerification: async () => {
        try {
          const res = await axiosInstance.post("/auth/resend-verification");
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Could not resend verification email"));
        }
      },

      forgotPassword: async (phone: string) => {
        try {
          const res = await axiosInstance.post("/auth/forgot-password", { phone });
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Could not process password reset request"));
        }
      },

      resetPassword: async (token: string, password: string, confirmPassword: string) => {
        try {
          const res = await axiosInstance.post("/auth/reset-password", { token, password, confirmPassword });
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Could not reset password"));
        }
      },

      requestAccountDeletion: async () => {
        try {
          const res = await axiosInstance.post("/auth/request-account-deletion");
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Could not request account deletion"));
        }
      },

      confirmAccountDeletion: async (token: string) => {
        try {
          const res = await axiosInstance.post("/auth/confirm-account-deletion", { token });
          if (res.data.success) {
            useVendorContextStore.getState().resetVendorProfile();
            useSocketStore.getState().disconnectSocket();
            await AsyncStorage.removeItem("auth-storage");
            set({ user: null });
          }
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Could not confirm account deletion"));
        }
      },

      requestAccountSetup: async (phone: string, email: string) => {
        try {
          const res = await axiosInstance.post("/auth/request-account-setup", { phone, email });
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Could not start account setup"));
        }
      },

      completeAccountSetup: async (token: string, password: string, confirmPassword: string) => {
        try {
          const res = await axiosInstance.post("/auth/complete-account-setup", { token, password, confirmPassword });
          if (res.data.user) {
            useVendorContextStore.getState().resetVendorProfile()
            set({ user: res.data.user })
            await registerPushToken();
          }
          return res.data;
        } catch (error: any) {
          throw new Error(errorMessage(error, "Could not complete account setup"));
        }
      },
    }),
    {
      name: "auth-storage",
      storage: createJSONStorage(() => AsyncStorage),
    }
  ))
