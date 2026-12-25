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
import { COLORS } from "../../theme/tokens";
import { authScreenStyles as styles } from "./authStyles";

interface Props {
  route?: any;
  navigation?: any;
  token?: string;
  onDone?: () => void;
}

export default function ResetPasswordScreen({ route, navigation, token: tokenProp, onDone }: Props) {
  const token = tokenProp ?? route?.params?.token;
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [secure, setSecure] = useState(true);
  const [loading, setLoading] = useState(false);
  const { resetPassword } = useAuthStore();

  const handleSubmit = async () => {
    if (!token) {
      Alert.alert("Invalid Link", "This reset link is missing its token. Please request a new one.");
      return;
    }
    if (password.length < 8) {
      Alert.alert("Check Password", "Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert("Check Password", "Passwords do not match.");
      return;
    }

    try {
      setLoading(true);
      await resetPassword(token, password, confirmPassword);
      Alert.alert("Password Updated", "Please log in with your new password.", [
        { text: "OK", onPress: () => (onDone ? onDone() : navigation?.navigate?.("Login")) },
      ]);
    } catch (error: any) {
      Alert.alert("Could Not Reset Password", error.message || "Please request a new reset link.");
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

          <Text style={styles.title}>Set a New Password</Text>
          <Text style={styles.subtitle}>Choose a strong password of at least 8 characters for your account.</Text>

          <Text style={styles.label}>New Password</Text>
          <View style={styles.passwordRow}>
            <TextInput
              style={[styles.input, styles.passwordInput]}
              placeholder="At least 8 characters"
              placeholderTextColor={COLORS.inkMuted}
              value={password}
              onChangeText={setPassword}
              secureTextEntry={secure}
              autoCapitalize="none"
              editable={!loading}
            />
            <TouchableOpacity style={styles.eyeButton} onPress={() => setSecure((prev) => !prev)} activeOpacity={0.7}>
              <Text style={styles.eyeText}>{secure ? "Show" : "Hide"}</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Confirm New Password</Text>
          <TextInput
            style={styles.input}
            placeholder="Re-enter your new password"
            placeholderTextColor={COLORS.inkMuted}
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry={secure}
            autoCapitalize="none"
            editable={!loading}
          />

          <TouchableOpacity
            style={[styles.primaryButton, loading && styles.disabledButton]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Reset Password</Text>}
          </TouchableOpacity>

          <TouchableOpacity style={styles.link} onPress={() => (onDone ? onDone() : navigation?.navigate?.("Login"))} activeOpacity={0.7}>
            <Text style={styles.linkText}>Back to Login</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
