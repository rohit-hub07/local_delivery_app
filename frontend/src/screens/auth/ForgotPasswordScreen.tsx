import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AppLogo from "../../components/AppLogo";
import { useAuthStore } from "../../context/vendorContext/AuthContext";
import { COLORS } from "../../theme/tokens";
import { authScreenStyles as styles } from "./authStyles";

export default function ForgotPasswordScreen({ navigation }: any) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const { forgotPassword } = useAuthStore();

  const handleSubmit = async () => {
    const normalized = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      Alert.alert("Check Your Email", "Please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      const res = await forgotPassword(normalized);
      setSent(true);
      Alert.alert("Check Your Email", res?.message || "If an account exists for this email address and it is verified, we've sent reset instructions.");
    } catch (error: any) {
      Alert.alert("Could Not Process Request", error.message || "Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.bg} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[styles.content, { maxWidth: 520, width: "100%", alignSelf: "center" }]} keyboardShouldPersistTaps="handled">
          <AppLogo />

          <Text style={styles.title}>Forgot Password</Text>
          <Text style={styles.subtitle}>
            Enter your registered email address. If your email is verified, we&apos;ll send a password reset link to it.
          </Text>

          <Text style={styles.label}>Your Email Address</Text>
          <TextInput
            style={styles.input}
            placeholder="you@example.com"
            placeholderTextColor={COLORS.inkMuted}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loading}
          />

          {sent ? (
            <Text style={[styles.helper, { color: COLORS.success, marginBottom: 16 }]}>
              If an account exists for this email address and it is verified, reset instructions are on their way.
            </Text>
          ) : null}

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.disabledButton]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Send Reset Link</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={styles.link} onPress={() => navigation?.navigate?.("Login")} activeOpacity={0.7}>
            <Text style={styles.linkText}>Back to Login</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
