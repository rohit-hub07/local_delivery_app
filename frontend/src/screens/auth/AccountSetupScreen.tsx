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

interface Props {
  route?: any;
  navigation?: any;
  phone?: string;
  token?: string;
  onDone?: () => void;
}

export default function AccountSetupScreen({ route, navigation, phone: phoneProp, token: tokenProp, onDone }: Props) {
  const initialPhone = phoneProp ?? route?.params?.phone ?? "";
  const token = tokenProp ?? route?.params?.token;
  const [phone, setPhone] = useState(initialPhone);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [secure, setSecure] = useState(true);
  const [loading, setLoading] = useState(false);
  const [requested, setRequested] = useState(false);
  const { requestAccountSetup, completeAccountSetup } = useAuthStore();

  const handleRequest = async () => {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      Alert.alert("Check Your Number", "Please enter a correct 10-digit phone number.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      Alert.alert("Check Your Email", "Please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);
      const res = await requestAccountSetup(normalized, email.trim().toLowerCase());
      setRequested(true);
      Alert.alert("Check Your Email", res?.message || "We've sent setup instructions to your email.");
    } catch (error: any) {
      Alert.alert("Could Not Start Setup", error.message || "Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleComplete = async () => {
    if (!token) return;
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
      await completeAccountSetup(token, password, confirmPassword);
      Alert.alert("Setup Complete", "Your account is reaOA.", [
        { text: "OK", onPress: () => (onDone ? onDone() : navigation?.navigate?.("Login")) },
      ]);
    } catch (error: any) {
      Alert.alert("Could Not Complete Setup", error.message || "Please request a new setup link.");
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
          <Text style={styles.title}>{token ? "Choose a Password" : "Finish Account Setup"}</Text>
          <Text style={styles.subtitle}>
            {token
              ? "Confirm your email and choose a password to finish activating your account."
              : "Existing accounts need an email address and a password before signing in."}
          </Text>

          {token ? (
            <>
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

              <Text style={styles.label}>Confirm Password</Text>
              <TextInput
                style={styles.input}
                placeholder="Re-enter your password"
                placeholderTextColor={COLORS.inkMuted}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={secure}
                autoCapitalize="none"
                editable={!loading}
              />

              <TouchableOpacity
                style={[styles.primaryButton, loading && styles.disabledButton]}
                onPress={handleComplete}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Complete Setup</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={styles.label}>Your Phone Number</Text>
              <TextInput
                style={styles.input}
                placeholder="10-digit number"
                placeholderTextColor={COLORS.inkMuted}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                editable={!loading}
                maxLength={15}
              />

              <Text style={styles.label}>Email Address</Text>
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

              {requested ? (
                <Text style={[styles.helper, { color: COLORS.success, marginBottom: 16 }]}>
                  Open the link sent to your email to finish setting up your password.
                </Text>
              ) : null}

              <TouchableOpacity
                style={[styles.primaryButton, loading && styles.disabledButton]}
                onPress={handleRequest}
                disabled={loading}
                activeOpacity={0.85}
              >
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Send Setup Link</Text>}
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity style={styles.link} onPress={() => (onDone ? onDone() : navigation?.navigate?.("Login"))} activeOpacity={0.7}>
            <Text style={styles.linkText}>Back to Login</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
