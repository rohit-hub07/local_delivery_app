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
import { useAuthStore } from "../../context/vendorContext/AuthContext";
import { normalizePhone } from "../../utils/phone";
import { COLORS } from "../../theme/tokens";
import { authScreenStyles as styles } from "./authStyles";

export default function ForgotPasswordScreen({ navigation }: any) {
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const { forgotPassword } = useAuthStore();

  const handleSubmit = async () => {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      Alert.alert("Check Your Number", "Please enter a correct 10-digit phone number.");
      return;
    }

    try {
      setLoading(true);
      const res = await forgotPassword(normalized);
      setSent(true);
      Alert.alert("Check Your Email", res?.message || "If an account exists for this number with a verified email, we've sent reset instructions.");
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
          <View style={styles.iconCircle}>
            <Text style={styles.iconText}>OA</Text>
          </View>

          <Text style={styles.title}>Forgot Password</Text>
          <Text style={styles.subtitle}>
            Enter your registered phone number. If your email is verified, we&apos;ll send a password reset link to your registered email address.
          </Text>

          <Text style={styles.label}>Your Phone Number</Text>
          <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
            <View style={{ borderWidth: 1.5, borderColor: COLORS.border, borderRadius: 14, paddingHorizontal: 14, height: 52, backgroundColor: COLORS.inputBg, justifyContent: "center" }}>
              <Text style={{ fontWeight: "700", color: COLORS.ink }}>+91</Text>
            </View>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              placeholder="10-digit number"
              placeholderTextColor={COLORS.inkMuted}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              editable={!loading}
              maxLength={15}
            />
          </View>

          {sent ? (
            <Text style={[styles.helper, { color: COLORS.success, marginBottom: 16 }]}>
              If an account exists for this phone number with a verified email, reset instructions are on their way.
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
