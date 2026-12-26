import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";


export const axiosInstance = axios.create({
  baseURL: process.env.EXPO_PUBLIC_BACKEND_URL,
  withCredentials: true,
  headers: {
    "Content-Type": "application/json",
  },
});

let handlingUnauthorized = false;

axiosInstance.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || "");
    const isAuthRequest = url.includes("/auth/login") || url.includes("/auth/signup") || url.includes("/auth/forgot-password");

    if (status === 401 && !isAuthRequest && !handlingUnauthorized) {
      handlingUnauthorized = true;
      try {
        const [{ useAuthStore }, { useVendorContextStore }, { useSocketStore }] = await Promise.all([
          import("../context/vendorContext/AuthContext"),
          import("../context/vendorContext/VendorContext"),
          import("../context/websocket/WebSocketStore"),
        ]);

        if (useAuthStore.getState().user) {
          useVendorContextStore.getState().resetVendorProfile();
          useSocketStore.getState().disconnectSocket();
          await AsyncStorage.removeItem("auth-storage").catch(() => {});
          useAuthStore.setState({ user: null });
        }
      } finally {
        handlingUnauthorized = false;
      }
    }

    return Promise.reject(error);
  }
);

// export default api;