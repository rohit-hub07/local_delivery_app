import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  Linking,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Toast from "react-native-toast-message";
import AppLogo from "../../components/AppLogo";
import { useAuthStore } from "../../context/vendorContext/AuthContext";
import { normalizePhone } from "../../utils/phone";
import { useResponsive } from "../../utils/responsive";
import { COLORS, SHADOWS } from "../../theme/tokens";

export default function LoginScreen({ navigation }: any) {
  const [phoneNumber, setPhoneNumber] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [secure, setSecure] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(false);
  const { login } = useAuthStore();
  const { width, isTablet, isSmallDevice, gutter, maxWidth, rf, ms } =
    useResponsive();

  const iconSize = isSmallDevice ? ms(64) : ms(76);
  const titleFontSize = isSmallDevice ? rf(24) : rf(28);
  const subtitleFontSize = isSmallDevice ? rf(14) : rf(16);
  const buttonHeight = isSmallDevice ? ms(52) : ms(56);

  const handleLogin = async () => {
    const normalized = normalizePhone(phoneNumber);
    if (!normalized) {
      Alert.alert("Check Your Number", "Please enter a correct 10-digit phone number.");
      return;
    }
    if (!password) {
      Alert.alert("Missing Password", "Please enter your password.");
      return;
    }

    try {
      setLoading(true);
      await login({ phone: normalized, password });
      Toast.show({
        type: "success",
        text1: "Welcome back!",
        position: "top",
        visibilityTime: 2000,
      });
    } catch (error: any) {
      const setupRequired = error?.message?.includes("password set before signing in");
      if (setupRequired) {
        navigation.navigate("AccountSetup", { phone: normalized });
        return;
      }
      Toast.show({
        type: "error",
        text1: "Login Failed",
        text2: error.message || "Something went wrong. Please try again.",
        position: "top",
        visibilityTime: 3000,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "left", "right", "bottom"]}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.bg} />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: gutter,
            paddingVertical: ms(24),
            maxWidth: isTablet ? 720 : 520,
            width: "100%",
            alignSelf: "center",
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.formInner}>
            <AppLogo size={iconSize} />

            <Text style={[styles.title, { fontSize: titleFontSize }]}>
              Welcome Back
            </Text>
            <Text style={[styles.subtitle, { fontSize: subtitleFontSize }]}>
              Enter your phone number and password to log in
            </Text>

            <Text style={[styles.label, { fontSize: rf(15) }]}>
              Your Phone Number
            </Text>
            <View style={styles.inputRow}>
              <View style={styles.countryCodeBox}>
                <Text style={[styles.countryCodeText, { fontSize: rf(15) }]}>
                  +91
                </Text>
              </View>
              <TextInput
                style={[styles.input, { fontSize: rf(17), padding: ms(14) }]}
                placeholder="10-digit number"
                placeholderTextColor={COLORS.inkMuted}
                value={phoneNumber}
                onChangeText={setPhoneNumber}
                keyboardType="phone-pad"
                editable={!loading}
                maxLength={15}
              />
            </View>

            <Text style={[styles.label, { fontSize: rf(15), marginTop: 18 }]}>
              Password
            </Text>
            <View style={styles.passwordRow}>
              <TextInput
                style={[styles.input, styles.passwordInput, { fontSize: rf(17), padding: ms(14) }]}
                placeholder="Enter your password"
                placeholderTextColor={COLORS.inkMuted}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={secure}
                editable={!loading}
                autoCapitalize="none"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setSecure((prev) => !prev)}
                activeOpacity={0.7}
              >
                <Text style={[styles.eyeText, { fontSize: rf(13) }]}>
                  {secure ? "Show" : "Hide"}
                </Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.forgotLink}
              onPress={() => !loading && navigation.navigate("ForgotPassword")}
              disabled={loading}
              activeOpacity={0.7}
            >
              <Text style={[styles.forgotText, { fontSize: rf(14) }]}>
                Forgot password?
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.primaryButton,
                { height: buttonHeight },
                loading && styles.disabledButton,
              ]}
              onPress={handleLogin}
              disabled={loading}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={[styles.buttonText, { fontSize: rf(17) }]}>
                  Log In
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.linkContainer}
              onPress={() => !loading && navigation.navigate("Signup")}
              disabled={loading}
              activeOpacity={0.7}
            >
              <View style={styles.linkRow}>
                <Text style={[styles.linkText, { fontSize: rf(15) }]}>
                  New here?
                </Text>
                <Text style={[styles.linkHighlight, { fontSize: rf(15) }]}>
                  Create an account
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.privacyLink}
              onPress={() => Linking.openURL(`${(process.env.EXPO_PUBLIC_BACKEND_URL ?? "").trim()}/privacy-policy`)}
              activeOpacity={0.7}
            >
              <Text style={[styles.privacyText, { fontSize: rf(13) }]}>Privacy Policy</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  formInner: {
    width: "100%",
  },
  title: {
    fontWeight: "800",
    marginBottom: 6,
    textAlign: "center",
    color: COLORS.ink,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontWeight: "500",
    color: COLORS.inkSoft,
    textAlign: "center",
    marginBottom: 30,
  },
  label: {
    fontWeight: "800",
    marginBottom: 10,
    color: "#1E293B",
  },
  inputRow: {
    flexDirection: "row",
    gap: 10,
  },
  countryCodeBox: {
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    backgroundColor: COLORS.inputBg,
    alignItems: "center",
    justifyContent: "center",
  },
  countryCodeText: {
    fontWeight: "700",
    color: COLORS.ink,
  },
  passwordRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  passwordInput: {
    flex: 1,
  },
  eyeButton: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
  },
  eyeText: {
    color: COLORS.primaryDark,
    fontWeight: "700",
  },
  input: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: 14,
    fontWeight: "600",
    backgroundColor: COLORS.inputBg,
    color: COLORS.ink,
    letterSpacing: 0.5,
  },
  forgotLink: {
    alignSelf: "flex-end",
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 16,
  },
  forgotText: {
    color: COLORS.primary,
    fontWeight: "700",
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    ...SHADOWS.button,
  },
  disabledButton: {
    backgroundColor: COLORS.primaryMuted,
    shadowOpacity: 0,
    elevation: 0,
  },
  buttonText: {
    color: "#fff",
    fontWeight: "800",
  },
  linkContainer: {
    marginTop: 24,
    alignSelf: "stretch",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  linkRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    columnGap: 4,
    rowGap: 2,
  },
  linkText: {
    color: COLORS.inkSoft,
    fontWeight: "600",
    textAlign: "center",
    flexShrink: 1,
  },
  linkHighlight: {
    color: COLORS.primary,
    fontWeight: "800",
  },
  privacyLink: {
    marginTop: 8,
    alignSelf: "center",
    paddingVertical: 8,
  },
  privacyText: {
    color: COLORS.inkMuted,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
});
