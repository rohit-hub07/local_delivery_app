import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  AppState,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import { useAuthStore } from "../../context/vendorContext/AuthContext";
import { authScreenStyles as styles } from "./authStyles";
import { COLORS } from "../../theme/tokens";

interface Props {
  route?: any;
  navigation?: any;
  token?: string;
  email?: string;
  onContinue?: () => void;
}

const RESEND_COOLDOWN_SECONDS = 60;

export default function EmailVerificationScreen({ route, navigation, token: tokenProp, email: emailProp, onContinue }: Props) {
  const token = tokenProp ?? route?.params?.token;
  const user = useAuthStore((state) => state.user);
  const email = emailProp ?? route?.params?.email ?? user?.email;
  const { verifyEmail, resendVerification, authUser } = useAuthStore();

  const [verifying, setVerifying] = useState(Boolean(token));
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const verifiedOnce = useRef(false);

  useEffect(() => {
    if (!token || verifiedOnce.current) return;
    verifiedOnce.current = true;
    let active = true;
    (async () => {
      try {
        await verifyEmail(token);
        if (active) {
          setVerified(true);
          Toast.show({ type: "success", text1: "Email verified", position: "top" });
        }
      } catch (err: any) {
        if (active) setError(err.message || "Verification failed.");
      } finally {
        if (active) setVerifying(false);
      }
    })();
    return () => { active = false; };
  }, [token, verifyEmail]);

  const refreshStatus = useCallback(async () => {
    if (!user) return;
    try {
      await authUser();
    } catch {
      return;
    }
  }, [user, authUser]);

  useEffect(() => {
    if (token || !user) return;
    void refreshStatus();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refreshStatus();
    });
    return () => subscription.remove();
  }, [token, user, refreshStatus]);

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = setInterval(() => {
      setCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [countdown]);

  const handleResend = useCallback(async () => {
    setResending(true);
    try {
      await resendVerification();
      setError(null);
      setCountdown(RESEND_COOLDOWN_SECONDS);
      Toast.show({
        type: "success",
        text1: "Verification email sent",
        text2: "Check your inbox and spam folder.",
        position: "top",
      });
    } catch (err: any) {
      setError(err.message || "Could not resend verification email.");
    } finally {
      setResending(false);
    }
  }, [resendVerification]);

  const handleContinue = () => {
    if (onContinue) return onContinue();
    if (user) return navigation?.goBack?.();
    navigation?.navigate?.("Login");
  };

  const isVerified = verified || Boolean(user?.emailVerified);

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.bg} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={[styles.content, { maxWidth: 520, width: "100%", alignSelf: "center" }]} keyboardShouldPersistTaps="handled">
          <View style={styles.iconCircle}>
            <Text style={styles.iconText}>{isVerified ? "OK" : "!"}</Text>
          </View>

          <Text style={styles.title}>
            {verifying ? "Verifying your email" : isVerified ? "Email Verified" : "Verify Your Email"}
          </Text>
          <Text style={styles.subtitle}>
            {verifying
              ? "Please wait while we confirm your email address."
              : isVerified
                ? "Your email is confirmed. You can now recover your password and confirm account deletion by email."
                : "We sent a verification link to your email address. Open it to confirm your email."}
          </Text>

          {verifying ? (
            <ActivityIndicator size="large" color="#2563EB" />
          ) : (
            <>
              <View style={styles.statusCard}>
                <View style={styles.statusRow}>
                  <Text style={styles.statusLabel}>Email</Text>
                  <Text style={styles.statusValue}>{email || "Not provided"}</Text>
                </View>
                <View style={[styles.statusRow, { marginTop: 12 }]}>
                  <Text style={styles.statusLabel}>Status</Text>
                  <Text style={[styles.statusValue, isVerified ? styles.statusVerified : styles.statusPending]}>
                    {isVerified ? "Verified" : "Pending verification"}
                  </Text>
                </View>
              </View>

              {error ? <Text style={[styles.subtitle, { color: "#DC2626", marginBottom: 8 }]}>{error}</Text> : null}

              {!isVerified && user ? (
                <>
                  <TouchableOpacity
                    style={styles.primaryButton}
                    onPress={refreshStatus}
                    activeOpacity={0.85}
                  >
                    <Text style={styles.buttonText}>I've verified my email — refresh</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.secondaryButton, (resending || countdown > 0) && styles.disabledButton]}
                    onPress={handleResend}
                    disabled={resending || countdown > 0}
                    activeOpacity={0.85}
                  >
                    {resending ? (
                      <ActivityIndicator color="#2563EB" />
                    ) : (
                      <Text style={styles.secondaryButtonText}>
                        {countdown > 0 ? `Resend in ${countdown}s` : "Resend verification email"}
                      </Text>
                    )}
                  </TouchableOpacity>
                </>
              ) : null}

              <TouchableOpacity style={styles.secondaryButton} onPress={handleContinue} activeOpacity={0.8}>
                <Text style={styles.secondaryButtonText}>
                  {isVerified ? "Continue" : "Continue to app"}
                </Text>
              </TouchableOpacity>

              <Text style={styles.helper}>
                Didn&apos;t receive the email? Check your spam folder or resend after the cooldown.
              </Text>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
